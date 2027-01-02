import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from telegram_config import config
from telegram_send import checked_topics, send, TOPICS
from telegram_setup import find_group, provision

IDS = dict(zip(TOPICS, range(1, 9)))
CHAT = "-10012345"


class TelegramTests(unittest.TestCase):
    def test_group_binding(self):
        def message(chat=-1, **values):
            return {"message": {"chat": dict({"id": chat, "type": "supergroup", "is_forum": True}, **values),
                                "text": "/random@mybot"}}
        self.assertEqual(-1, find_group([message()], "/random@mybot"))
        for updates in ([message(), message(-2)], [message(username="public")],
                        [message(type="private")], [message(is_forum=False)], []):
            with self.assertRaises(ValueError):
                find_group(updates, "/random@mybot")
        with self.assertRaises(ValueError):
            find_group([message()], "/wrong@mybot")

    @patch("telegram_setup.time.sleep")
    @patch("telegram_setup.post")
    @patch("telegram_setup.api")
    def test_resume_after_interrupt(self, api, post, sleep):
        api.side_effect = [{"message_thread_id": i} for i in IDS.values()]
        post.side_effect = RuntimeError()
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp, "topics.json")
            with self.assertRaises(RuntimeError):
                provision("fake", -1, 99, {}, path)
            post.side_effect = None
            self.assertEqual(provision("fake", -1, 99, json.loads(path.read_text()), path), IDS)
            self.assertEqual(api.call_count, 8)
            self.assertEqual(post.call_count, 9)

    def test_config(self):
        data = config(CHAT, IDS)
        self.assertEqual(data.count("send_resolved: true"), 6)
        for key in ("critical", "warning", "dev", "security", "sentry", "backup"):
            self.assertIn(f"message_thread_id: {IDS[key]}\n", data)
        self.assertNotIn("message_thread_id", config("777", None))
        for mapping in (None, {}, dict(IDS, dev="2"), dict(IDS, dev=1), dict(IDS, dev=-2)):
            with self.assertRaises(ValueError):
                checked_topics(mapping)
        for value in ("0", "234", CHAT + "\noverride: 1"):
            with self.assertRaises(ValueError):
                config(value, IDS)

    def test_dashboard_links(self):
        data = config(CHAT, IDS)
        with open("dashboards/api.json") as dashboard:
            api = json.load(dashboard)
        with open("dashboards/dealdo.json") as dashboard:
            overview = json.load(dashboard)
        for board in (api, overview):
            self.assertIn(f'https://grafana.dealdo.site/d/{board["uid"]}?var-env=', data)
        for key in ("env", "route", "method"):
            self.assertIn(key, {var["name"] for var in api["templating"]["list"]})
            self.assertIn(f"var-{key}=", data)
        logs = next(p for p in api["panels"] if p["type"] == "logs")
        self.assertIn(f'viewPanel={logs["id"]}"', data)
        self.assertIn("$alert.StartsAt.UnixMilli", data)
        self.assertIn("equal: [env, method, route]", data)

    @patch("telegram_send.api", return_value={"message_id": 100, "chat": {"id": int(CHAT)},
                                              "message_thread_id": IDS["reports"]})
    def test_sender(self, api):
        with tempfile.TemporaryDirectory() as tmp, patch("telegram_send.BASE", Path(tmp)):
            self.assertFalse(send("reports", "not configured"))
            Path(tmp, "telegram.topics").write_text(json.dumps(IDS))
            Path(tmp, "telegram.chat").write_text(CHAT)
            Path(tmp, "telegram.token").write_text("123456:example")
            self.assertFalse(send("other", "no fallback"))
            api.assert_not_called()
            self.assertTrue(send("reports", "test"))
            self.assertEqual(api.call_args.kwargs["message_thread_id"], IDS["reports"])
            self.assertEqual(api.call_args.kwargs["chat_id"], int(CHAT))
            api.side_effect = RuntimeError("offline")
            self.assertFalse(send("backup", "test"))


class AutoTests(unittest.TestCase):
    def setUp(self):
        import telegram_setup
        import os
        from contextlib import chdir
        self.setup = telegram_setup
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(chdir(self.root))
        old = os.umask(0o077)
        self.addCleanup(os.umask, old)
        self.dest = self.root / "staging"
        self.dest.mkdir()
        (self.root / "data").mkdir()
        self.token = "123456:example"
        self.chat = int(CHAT)
        self.room = dict(id=self.chat, title="Team", type="supergroup", is_forum=True)
        self.nonce = "a" * 24
        self.enterContext(patch("telegram_setup.secrets.token_hex", return_value=self.nonce))
        self.command = "/dealdo_" + self.nonce + "@my_demo_bot"
        self.challenge = {"message": {"text": self.command, "chat": self.room,
                                     "from": {"id": 29, "is_bot": False}}}
        self.inputs = self.enterContext(patch("builtins.input", side_effect=AssertionError("unexpected question")))
        self.getpass = self.enterContext(patch("telegram_setup.getpass", return_value=self.token))
        self.api = self.enterContext(patch("telegram_setup.api"))
        self.post = self.enterContext(patch("telegram_setup.post"))
        self.enterContext(patch("telegram_setup.time.sleep"))
        self.me = dict(id=123456, username="my_demo_bot", is_bot=True)
        self.admin = {"status": "creator", "user": {"id": 29}}
        self.member = {"status": "member"}

    def preexisting(self):
        for suffix, value in (("chat", CHAT), ("token", self.token), ("topics", json.dumps(IDS))):
            Path("telegram." + suffix).write_text(value)
        Path("data/topic-setup.json").write_text(json.dumps({f"123456:{CHAT}": IDS}))

    def test_setup_no_manual_questions(self):
        self.api.side_effect = [self.me, {"url": ""}, [], [self.challenge], self.admin, self.room,
                                {"can_manage_topics": True},
                                *[{"message_thread_id": n} for n in IDS.values()],
                                {"status": "administrator"}, self.member, self.room]
        self.setup.setup(self.dest, auto=True)
        self.getpass.assert_called_once()
        self.assertEqual(self.post.call_count, 9)
        self.assertEqual(json.loads((self.dest / "telegram.topics").read_text()), IDS)
        self.assertEqual((self.dest / "telegram.chat").read_text(), CHAT)
        self.assertTrue(all("offset" not in c.kwargs for c in self.api.call_args_list))

    def test_existing_rechecked_without_creating_topics_or_prompting(self):
        self.preexisting()
        self.api.side_effect = [self.me, {"url": ""}, self.room, self.member, self.room]
        self.setup.setup(self.dest, auto=True)
        self.getpass.assert_not_called()
        self.assertEqual([c.args[1] for c in self.api.call_args_list],
                         ["getMe", "getWebhookInfo", "getChat", "getChatMember", "getChat"])
        self.assertEqual((self.dest / "telegram.token").read_text(), self.token)
        self.assertEqual(self.post.call_count, 1)

    def test_incomplete_or_conflicting_binding_rejected(self):
        self.preexisting()
        Path("telegram.chat").unlink()
        with self.assertRaises(SystemExit):
            self.setup.setup(self.dest, auto=True)
        self.api.assert_not_called()
        self.preexisting()
        Path("telegram.topics").write_text(json.dumps(dict(IDS, dev=17)))
        self.api.side_effect = [self.me, {"url": ""}, self.room]
        with self.assertRaises(SystemExit):
            self.setup.setup(self.dest, auto=True)
        self.getpass.assert_not_called()
        self.post.assert_not_called()
        self.assertFalse(any(self.dest.iterdir()))

    def test_reject_unsafe_commands_and_sender(self):
        invalid = [dict(chat=dict(self.room, username="public")), dict(forward_origin={}),
                   dict(legacy=True, forward_date=1), dict(sender_chat=self.room), dict(via_bot={}),
                   {"from": {"is_bot": True, "id": 23}}, {"from": {}}]
        for extra in invalid:
            self.api.side_effect = [[{"message": self.challenge["message"] | extra}]]
            with self.assertRaises((ValueError, SystemExit)):
                self.setup.wait_group(self.token, self.command)
        for replies in ([[self.challenge, self.challenge]], [[self.challenge], dict(self.admin, status="member")],
                        [[self.challenge], dict(self.admin, user={"id": 42})]):
            self.api.side_effect = replies
            with self.assertRaises(SystemExit):
                self.setup.wait_group(self.token, self.command)
        self.post.assert_not_called()

    def test_timeout_and_webhook(self):
        with patch("telegram_setup.time.monotonic", side_effect=[0, 301, 0, 301]):
            with self.assertRaises(SystemExit):
                self.setup.wait_group(self.token, self.command)
            with self.assertRaises(SystemExit):
                self.setup.wait_member(self.token, self.chat, 123456)
        self.api.side_effect = [self.me, {"url": "https://example.test/"}]
        with self.assertRaises(SystemExit):
            self.setup.setup(self.dest, auto=True)
        self.post.assert_not_called()
        self.assertFalse(any(self.dest.iterdir()))
