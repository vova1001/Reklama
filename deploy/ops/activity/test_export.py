import gzip
import io
import json
from contextlib import contextmanager, redirect_stdout, redirect_stderr
from datetime import datetime, timezone
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

import export

NOW = datetime(2026, 3, 1, 0, 20, tzinfo=timezone.utc)
DAY = "2026-02-28"
ROW = b'{"id":123,"action":"view","object_id":null}\n'
CIPHER = b"age-encryption.org/v1\n" + b"x" * 250


class TestExport(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.enterContext(patch.object(export, "DATA", Path(temp.name)))
        self.directory = export.DATA / "dev"
        self.directory.mkdir(mode=0o700)
        self.settings = dict(recipient="age1" + "a" * 58, start=DAY, telegram=False)
        self.configure()
        self.archive = self.directory / DAY / f"activity-dev-{DAY}.jsonl.gz.age"
        self.meta = self.archive.parent / "meta.json"
        self.log = io.StringIO()
        self.enterContext(redirect_stdout(self.log))
        self.enterContext(redirect_stderr(self.log))
        self.deliver = Mock(return_value=True)
        self.enterContext(patch.dict("sys.modules", delivery=Mock(deliver=self.deliver)))
        self.reader = ROW + b"1\n"
        self.age_status = self.db_status = 0
        self.commands = []
        self.enterContext(patch.object(export, "process", self.process))

    def configure(self, **updates):
        self.settings.update(updates)
        export.write_json(self.directory / "config.json", self.settings)

    @contextmanager
    def process(self, args, stdout):
        self.commands.append(args)
        proc = Mock()
        proc.stdin = io.BytesIO()
        # Observe the bytes written to a simulated pipe after the writer closes it.
        proc.stdin.close = lambda: None
        if args[0] == "docker":
            proc.wait.return_value = self.db_status
            proc.stdout = io.BytesIO(self.reader)
            yield proc
            self.sql = proc.stdin.getvalue()
        else:
            self.assertEqual(args, ["age", "-r", self.settings["recipient"]])
            proc.wait.return_value = self.age_status
            stdout.write(CIPHER)
            yield proc
            self.compressed = proc.stdin.getvalue()

    def test_completed_day_only_utc_and_no_plaintext(self):
        self.assertTrue(export.run("dev", now=NOW))
        self.assertEqual(gzip.decompress(self.compressed), ROW)
        self.assertIn(b"READ ONLY", self.sql)
        self.assertIn(b"statement_timeout", self.sql)
        self.assertIn(b">= '2026-02-28T00:00:00Z'", self.sql)
        self.assertIn(b"< '2026-03-01T00:00:00Z'", self.sql)
        self.assertIn(b"ORDER BY occurred_at, id", self.sql)
        self.assertNotIn(b"SELECT *", self.sql)
        self.assertIn("reklama-dev-db-1", self.commands[1])
        self.assertIn("ON_ERROR_STOP=1", self.commands[1])
        self.assertEqual(self.archive.read_bytes(), CIPHER)
        self.assertEqual(json.loads(self.meta.read_text())["count"], 1)
        for file in self.directory.rglob("*"):
            if file.is_file():
                self.assertEqual(file.stat().st_mode & 0o777, 0o600)
                self.assertNotIn(b"view", file.read_bytes())
        self.assertNotIn("view", self.log.getvalue())
        # Enabling delivery later must never send a previous local-only archive.
        self.configure(telegram=True, telegram_user_id=101, bot_id=203)
        self.assertTrue(export.run("dev", now=NOW))
        self.assertEqual(len(self.commands), 2)
        self.deliver.assert_not_called()

    def test_empty_day_and_prod_isolation(self):
        prod = export.DATA / "prod"
        prod.mkdir(mode=0o700)
        export.write_json(prod / "config.json", self.settings)
        self.reader = b"0\n"
        self.assertTrue(export.run("prod", now=NOW))
        self.assertIn("reklama-prod-db-1", self.commands[1])
        self.assertFalse(self.archive.exists())
        self.assertEqual(gzip.decompress(self.compressed), b"")
        self.assertEqual(json.loads((prod / DAY / "meta.json").read_text())["count"], 0)

    def test_incomplete_or_failed_streams_never_published(self):
        for db, age, data in [(1, 0, ROW + b"1\n"), (0, 1, b"0\n"),
                              (0, 0, ROW), (0, 0, ROW + b"2\n"), (0, 0, b"0\n" + ROW)]:
            with self.subTest(db=db, age=age, data=data):
                self.db_status, self.age_status, self.reader = db, age, data
                self.assertFalse(export.run("dev", now=NOW))
                self.assertFalse(self.archive.parent.exists())
                self.assertFalse(list(self.directory.glob(".activity-*")))
        self.reader = ROW + b"1\n"
        self.assertTrue(export.run("dev", now=NOW))
        self.assertTrue(self.archive.exists())

    def test_retry_telegram_without_recreating_or_redirecting_archive(self):
        self.configure(telegram=True, telegram_user_id=101, bot_id=203)
        self.deliver.side_effect = [False, True]
        self.assertFalse(export.run("dev", now=NOW))
        self.deliver.assert_called_once_with("dev", self.archive, DAY, 1)
        original = self.settings.copy()
        for change in (dict(recipient="age1" + "b" * 58), dict(telegram_user_id=4), dict(bot_id=5)):
            self.configure(**(original | change))
            self.assertTrue(export.run("dev", now=NOW))
        self.assertEqual(self.deliver.call_count, 1)
        self.configure(**original)
        self.assertTrue(export.run("dev", now=NOW))
        self.assertTrue(export.run("dev", now=NOW))
        self.assertEqual(self.deliver.call_count, 2)
        self.assertTrue(json.loads(self.meta.read_text())["sent"])
        self.assertEqual(len(self.commands), 2)

    def test_oversized_and_tampered_archives_never_sent(self):
        self.configure(telegram=True, telegram_user_id=101, bot_id=203)
        with patch.object(export, "MAX_UPLOAD", 1):
            self.assertFalse(export.run("dev", now=NOW))
        self.assertTrue(self.archive.exists())
        self.archive.write_bytes(CIPHER[:-1] + b"z")
        self.assertFalse(export.run("dev", now=NOW))
        self.deliver.assert_not_called()

    def test_pending_forum_export_never_changes_target(self):
        forum = dict(env="dev", recipient=self.settings["recipient"], topic="reports", bot_id=1234567,
                     chat_id=-1001234567890, thread_id=42)
        self.configure(telegram=True, forum=forum)
        self.deliver.side_effect = [False, True]
        self.assertFalse(export.run("dev", now=NOW))
        for update in (dict(chat_id=-1001234567891), dict(thread_id=77), dict(bot_id=7654321),
                       dict(recipient="age1" + "b" * 58)):
            binding = forum | update
            self.configure(forum=binding, recipient=binding["recipient"])
            self.assertTrue(export.run("dev", now=NOW))
        del self.settings["forum"]
        self.configure(telegram_user_id=42, bot_id=1234567, recipient=forum["recipient"])
        self.assertTrue(export.run("dev", now=NOW))
        self.assertEqual(self.deliver.call_count, 1)
        del self.settings["telegram_user_id"], self.settings["bot_id"]
        self.configure(forum=forum)
        self.assertTrue(export.run("dev", now=NOW))
        self.assertEqual(self.deliver.call_count, 2)
        self.assertTrue(json.loads(self.meta.read_text())["sent"])

    def test_catchup_cap_and_expiry_measured_from_export(self):
        self.configure(start="2021-01-01")
        self.assertTrue(export.run("dev", now=NOW))
        self.assertEqual(len(self.commands), 60)
        preserved = self.directory / "other.jsonl.gz.age"
        preserved.write_text("untouched")
        self.assertTrue(export.run("dev", now=NOW + export.RETAIN - export.DAY))
        self.assertEqual(len(list(self.directory.glob("*/*.age"))), 36)
        self.assertTrue(export.run("dev", now=NOW + export.RETAIN))
        self.assertFalse(self.archive.exists())
        self.assertTrue(self.meta.exists())
        self.assertEqual(len(list(self.directory.glob("*/*.age"))), 7)
        self.assertTrue(export.run("dev", now=NOW + export.RETAIN))
        self.assertEqual(len(self.commands), 2 * 37)
        self.assertEqual(preserved.read_text(), "untouched")

    def test_never_prune_a_link(self):
        self.assertTrue(export.run("dev", now=NOW))
        other = self.directory / "other"
        self.archive.rename(other)
        self.archive.symlink_to(other)
        self.assertFalse(export.run("dev", now=NOW + export.RETAIN))
        self.assertTrue(self.archive.is_symlink())
        self.assertEqual(other.read_bytes(), CIPHER)

    def test_interrupted_staging_uses_only_registered_files(self):
        self.assertTrue(export.run("dev", now=NOW))
        interrupted = self.directory / ".activity-test1234"
        self.archive.parent.rename(interrupted)
        other = interrupted / "other.age"
        other.write_text("untouched")
        self.assertTrue(export.run("dev", now=NOW))
        self.assertEqual(list(interrupted.iterdir()), [other])
        self.assertEqual(other.read_text(), "untouched")
        self.assertTrue(self.archive.exists())

    def test_config_ownership_and_lock_fail_closed(self):
        with export.locked("dev"), self.assertRaises(BlockingIOError):
            export.run("dev", now=NOW)
        with self.assertRaises(ValueError):
            export.run("../prod", now=NOW)
        (self.directory / "config.json").chmod(0o644)
        with self.assertRaises(ValueError):
            export.run("dev", now=NOW)
        self.configure(telegram="yes")
        with self.assertRaises(ValueError):
            export.run("dev", now=NOW)
        self.assertFalse(self.commands)


if __name__ == "__main__":
    unittest.main()
