import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch, Mock

import delivery
import export
import setup

TOKEN = "1234567:not-a-real-bot-token"
CIPHER = b"age-encryption.org/v1\n" + b"x" * 250
KEY = "age1" + "a" * 58
CHAT = 123456
FORUM = dict(recipient=KEY, bot_id=1234567, chat_id=-1001234567890, thread_id=27, topic="reports", env="dev")


def dm(uid=CHAT, **fields):
    message = {"text": "/dealdo_01", "from": {"id": uid, "is_bot": False},
               "chat": {"type": "private", "id": uid}}
    return {"message": {**message, **fields}}


class TestDelivery(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.enterContext(patch.object(export, "DATA", Path(temp.name).resolve()))
        self.folder = export.DATA / "dev"
        self.folder.mkdir(mode=0o700)
        self.config = dict(start="2026-03-01", telegram=True, recipient=KEY,
                           bot_id=1234567, telegram_user_id=CHAT)
        self.connect = self.enterContext(patch("http.client.HTTPSConnection"))
        self.con = self.connect.return_value
        self.response = self.con.getresponse.return_value
        self.response.status = 200
        self.respond(CHAT)

    def respond(self, uid, kind="private"):
        self.response.read.return_value = json.dumps({
            "ok": True, "result": {"chat": {"id": uid, "type": kind},
                                   "document": {"file_size": len(CIPHER)}}}).encode()

    def test_only_direct_private_pairing(self):
        self.assertEqual(setup.private_chat([dm()], "/dealdo_01"), CHAT)
        for updates in ([], [dm(), dm(33)], [dm(-5)], [dm(text="other")],
                        [dm(chat={"type": "group", "id": CHAT})], [dm(forward_origin={})],
                        [dm(**{"from": {"id": CHAT, "is_bot": True}})],
                        [dm(chat={"type": "private", "id": 55})]):
            with self.assertRaises(ValueError):
                setup.private_chat(updates, "/dealdo_01")

    def test_upload_requires_private_recipient_and_ciphertext(self):
        for uid, data, name, size in ((-1, CIPHER, "check.age", 22), (CHAT, b"plain", "check.age", 5),
                                      (CHAT, CIPHER, "../test.age", 22),
                                      (CHAT, CIPHER, "check.age", export.MAX_UPLOAD + 1)):
            with self.assertRaises(ValueError):
                delivery.upload(TOKEN, uid, io.BytesIO(data), size, name, "")
        self.connect.assert_not_called()

    def test_pairing_code_round_trip(self):
        fake = self.enterContext(patch.object(setup, "api", side_effect=[
            {"is_bot": True, "id": 1234567, "username": "my_example_bot"}, {"url": ""}, [dm()]]))
        self.enterContext(patch.object(setup.secrets, "token_hex", return_value="01"))
        self.enterContext(patch.object(setup.secrets, "randbelow", return_value=123))
        self.enterContext(patch.object(setup.subprocess, "run", return_value=Mock(stdout=CIPHER)))
        self.enterContext(patch("builtins.input", side_effect=[KEY, "", "y"]))
        self.enterContext(patch.object(setup.getpass, "getpass", side_effect=[TOKEN, "00000123"]))
        cfg, token = setup.pair("dev")
        self.assertEqual(token, TOKEN)
        self.assertEqual(cfg, {k: v for k, v in self.config.items() if k != "start"})
        self.assertNotIn("offset", fake.call_args.kwargs)
        self.assertEqual(self.con.send.call_args_list[1].args[0].read(), CIPHER)

    def test_bad_key_or_code_stops_before_saving(self):
        with self.assertRaises(ValueError):
            setup.challenge_file("AGE-SECRET-KEY-1-INVALID", "123")
        self.enterContext(patch.object(setup, "api", side_effect=[
            {"is_bot": True, "id": 1234567, "username": "my_example_bot"}, {"url": ""}, [dm()]]))
        self.enterContext(patch.object(setup.secrets, "token_hex", return_value="01"))
        self.enterContext(patch.object(setup, "challenge_file", return_value=CIPHER))
        self.enterContext(patch("builtins.input", side_effect=[KEY, "", "y"]))
        self.enterContext(patch.object(setup.getpass, "getpass", side_effect=[TOKEN, "incorrect"]))
        with self.assertRaises(ValueError):
            setup.pair("dev")
        self.assertEqual(list(self.folder.iterdir()), [])

    def test_secret_permissions_and_rollback(self):
        self.enterContext(patch.object(setup, "confirm"))
        setup.save(self.folder, self.config, TOKEN)
        private_token = self.folder / "telegram.token"
        export.private(private_token)
        self.assertNotIn(TOKEN, (self.folder / "config.json").read_text())
        self.enterContext(patch.object(export, "write_json", side_effect=OSError()))
        with self.assertRaises(OSError):
            setup.save(self.folder, self.config, TOKEN + "new")
        self.assertEqual(private_token.read_text(), TOKEN)

    def test_forum_pairing_uses_existing_bot_with_no_extra_token(self):
        self.enterContext(patch.object(setup, "confirm"))
        with patch.object(setup.forum_files, "pair", return_value=FORUM) as pair:
            config, token = setup.pair("dev", forum=True)
            pair.assert_called_once_with("dev", "reports")
        self.assertIsNone(token)
        config["start"] = "2026-03-01"
        setup.save(self.folder, config, token)
        self.assertFalse((self.folder / "telegram.token").exists())
        self.assertEqual(export.load_config(self.folder), dict(telegram=True, recipient=KEY,
                                                            start="2026-03-01", forum=FORUM))
        day = "2026-03-01"
        path = self.folder / day / f"activity-dev-{day}.jsonl.gz.age"
        path.parent.mkdir(mode=0o700)
        path.write_bytes(CIPHER)
        path.chmod(0o600)
        with patch.object(delivery.forum_files, "send_archive", return_value=True) as send:
            self.assertTrue(delivery.deliver("dev", path, day, 2))
            send.assert_called_once_with(FORUM, path, f"DealDo · DEV · журнал за {day} UTC · 2 событий · age")
            with patch.object(export, "MAX_UPLOAD", 1), self.assertRaises(ValueError):
                delivery.deliver("dev", path, day, 2)
            send.assert_called_once()
        self.connect.assert_not_called()

    def test_forum_change_never_mixes_credentials_or_targets(self):
        self.enterContext(patch.object(setup, "confirm"))
        setup.save(self.folder, self.config, TOKEN)
        token_path = self.folder / "telegram.token"
        config = dict(telegram=True, start="2026-04-02", recipient=KEY, forum=FORUM)
        for update in (dict(telegram=False), dict(telegram_user_id=CHAT), dict(bot_id=1234567),
                       dict(recipient="age1" + "b" * 58), dict(forum=FORUM | dict(env="prod")),
                       dict(forum=FORUM | dict(topic="backup"))):
            with self.subTest(update=update), self.assertRaises(ValueError):
                setup.save(self.folder, config | update, None)
        with patch.object(export, "write_json", side_effect=OSError()), self.assertRaises(OSError):
            setup.save(self.folder, config, None)
        self.assertEqual(token_path.read_text(), TOKEN)
        self.assertEqual(export.load_config(self.folder), self.config)
        setup.save(self.folder, config, None)
        self.assertFalse(token_path.exists())
        self.assertEqual(export.load_config(self.folder)["start"], "2026-04-02")
        self.connect.assert_not_called()

    def test_deliver_checks_environment_and_telegram_result(self):
        self.enterContext(patch.object(setup, "confirm"))
        setup.save(self.folder, self.config, TOKEN)
        day = "2026-03-01"
        file = self.folder / day / f"activity-dev-{day}.jsonl.gz.age"
        file.parent.mkdir(mode=0o700)
        file.write_bytes(CIPHER)
        file.chmod(0o600)
        with self.assertRaises(ValueError):
            delivery.deliver("prod", file, day, 2)
        self.connect.assert_not_called()
        self.assertTrue(delivery.deliver("dev", file, day, 2))
        self.connect.assert_called_once_with("api.telegram.org", timeout=40)
        headers = dict(call.args for call in self.con.putheader.call_args_list)
        sent = self.con.send.call_args_list
        self.assertEqual(int(headers["Content-Length"]), len(sent[0].args[0]) + len(CIPHER) + len(sent[2].args[0]))
        self.respond(CHAT + 1)
        self.assertFalse(delivery.deliver("dev", file, day, 2))
        self.respond(CHAT, "group")
        self.assertFalse(delivery.deliver("dev", file, day, 2))
        self.response.status = 302
        self.assertFalse(delivery.deliver("dev", file, day, 2))
        self.con.close.assert_called()
