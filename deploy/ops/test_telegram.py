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

    @patch("telegram_send.api", return_value={"message_id": 100})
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
