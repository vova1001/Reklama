"""No Telegram calls. Test the same forum and response validation used by the timers."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch, Mock

import forum_files as forum
from telegram_send import TOPICS


class ForumTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.enterContext(patch.object(forum, "BASE", self.root))
        self.threads = dict(zip(TOPICS, range(1, 9)))
        self.save("telegram.topics", json.dumps(self.threads).encode())
        self.save("telegram.token", b"123456:test-token")
        self.save("telegram.chat", b"-10012345")
        self.key = "age1" + "r" * 58
        self.target, _ = forum.settings("dev", "reports", self.key)
        self.chat = dict(id=-10012345, type="supergroup", is_forum=True, title="Team")
        self.api = self.enterContext(patch.object(forum, "api", return_value=self.chat))
        self.request = self.enterContext(patch("http.client.HTTPSConnection"))
        self.conn = self.request.return_value
        self.sleep = self.enterContext(patch.object(forum.time, "sleep"))
        self.data = forum.HEADER + b"x"*66
        self.file = self.save("activity-dev-2026-12-30.jsonl.gz.age", self.data)
        self.conn.getresponse.return_value = self.response()

    def save(self, name, data):
        path = self.root / name
        path.write_bytes(data)
        path.chmod(0o600)
        return path

    def response(self, **fields):
        result = dict(chat=self.chat.copy(), document=dict(file_size=len(self.data)),
                      message_thread_id=self.threads["reports"])
        result.update(fields)
        out = Mock(status=200)
        out.read.return_value = json.dumps(dict(ok=True, result=result)).encode()
        return out

    def send(self):
        return forum.send_archive(self.target, self.file, "daily")

    def test_recipient_filter(self):
        for bad in ("AGE-SECRET-KEY-1-secret", "age-plugin-test", "age1pq1", self.key+" extra"):
            self.assertFalse(forum.recipient_format(bad))
        for public in (self.key, "age1pq1" + "r" * 1952):
            self.assertTrue(forum.recipient_format(public))

    def test_correct_chat_thread_and_file(self):
        self.assertTrue(self.send())
        head, data, tail = (c.args[0] for c in self.conn.send.call_args_list)
        self.assertIn(b'name="chat_id"\r\n\r\n-10012345\r\n', head)
        self.assertIn(b'name="message_thread_id"\r\n\r\n8\r\n', head)
        self.assertEqual(data, self.data)
        self.assertNotIn(b"test-token", head)
        headers = dict(c.args for c in self.conn.putheader.call_args_list)
        self.assertEqual(int(headers["Content-Length"]), len(head + data + tail))

    def test_wrong_recipient_thread_size_and_http_error(self):
        for result in (dict(message_thread_id=7), dict(chat=dict(self.chat, id=-4)),
                       dict(chat=dict(self.chat, type="private")), dict(document=dict(file_size=1))):
            self.conn.getresponse.return_value = self.response(**result)
            self.assertFalse(self.send())
        self.conn.getresponse.return_value = self.response()
        self.conn.getresponse.return_value.status = 302
        self.assertFalse(self.send())

    def test_block_public_removed_changed_or_wrong_topic(self):
        for change in (dict(username="public"), dict(active_usernames=["public"]),
                       dict(id=-44), dict(is_forum=False), dict(type="group")):
            self.api.return_value = dict(self.chat, **change)
            with self.assertRaises(ValueError):
                self.send()
        self.api.return_value = self.chat
        for change in (dict(env="prod"), dict(thread_id=77), dict(topic="backup"),
                       dict(chat_id=-440), dict(bot_id=777777)):
            with self.assertRaises(ValueError):
                forum.send_archive(dict(self.target, **change), self.file, "daily")
        self.save("telegram.topics", json.dumps(dict(self.threads, reports=24)).encode())
        with self.assertRaises(ValueError):
            self.send()
        self.request.assert_not_called()

    def test_reject_plaintext_bad_permissions_symlink(self):
        self.file.write_bytes(b"plaintext")
        with self.assertRaises(ValueError):
            self.send()
        self.file.write_bytes(self.data)
        self.file.chmod(0o644)
        with self.assertRaises(ValueError):
            self.send()
        self.file.unlink()
        self.file.symlink_to(self.save("other", self.data))
        with self.assertRaises(ValueError):
            self.send()
        self.request.assert_not_called()

    def test_retry_after(self):
        limited = Mock(status=429)
        limited.read.return_value = b'{"ok":false,"parameters":{"retry_after":2}}'
        self.conn.getresponse.side_effect = [limited, self.response()]
        self.assertTrue(self.send())
        self.sleep.assert_called_once_with(2)

    def test_pairing_requires_proof(self):
        self.enterContext(patch("builtins.input", side_effect=[self.key, "y"]*2))
        self.enterContext(patch.object(forum.getpass, "getpass", side_effect=["00000000", "00000042"]))
        self.enterContext(patch.object(forum.secrets, "randbelow", return_value=42))
        age = self.enterContext(patch.object(forum.subprocess, "run", return_value=Mock(stdout=self.data)))
        with self.assertRaises(ValueError):
            forum.pair("dev", "reports")
        self.assertEqual(forum.pair("dev", "reports"), self.target)
        self.assertEqual(age.call_args.kwargs["input"], b"00000042\n")
        self.assertNotIn("test-token", str(self.target))

    def test_only_reports_and_only_bounded_daily_archives(self):
        with patch.object(forum, "MAX_BYTES", 32), self.assertRaises(ValueError):
            self.send()
        with self.assertRaises(ValueError):
            forum.settings("dev", "backup", self.key)
        for name in ("database.dump", "backup-dev-x.tar.age", "activity-prod-2026-12-30.jsonl.gz.age"):
            with self.assertRaises(ValueError):
                forum.send_archive(self.target, self.save(name, self.data), "daily")
        self.request.assert_not_called()
