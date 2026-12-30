"""Simulate the two SSH connections with no secrets or outbound calls."""
from contextlib import redirect_stdout
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import export
import setup

KEY = "age1" + "r"*58
SESSION = "a"*32
CODE = "01231234"
BINDING = dict(env="dev", recipient=KEY, chat_id=-10012345, thread_id=8, bot_id=456789, topic="reports")


class DevAutoTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = Path(tmp.name).resolve()
        self.enterContext(patch.object(export, "DATA", base / "activity"))
        self.enterContext(patch.object(setup, "TREE", base / "tree"))
        self.enterContext(patch.object(setup, "PENDING", base / "pending.json"))
        self.enterContext(patch.object(setup.secrets, "randbelow", return_value=int(CODE)))
        self.enterContext(patch.object(setup, "challenge_file", return_value=b"encrypted"))
        self.settings = self.enterContext(patch.object(setup.forum_files, "settings",
                                                        return_value=(BINDING, "dummy-token")))
        self.check_chat = self.enterContext(patch.object(setup.forum_files, "check_chat", return_value="Test chat"))
        self.document = self.enterContext(patch.object(setup.forum_files, "document", return_value=True))
        self.enterContext(patch("builtins.input", side_effect=AssertionError("unexpected prompt")))
        self.enterContext(patch.object(setup.getpass, "getpass", side_effect=AssertionError("unexpected prompt")))
        setup.TREE.write_text("1"*40)
        self.directory = export.DATA / "dev"
        self.path = self.directory / "config.json"
        self.out = self.enterContext(redirect_stdout(io.StringIO()))

    def prepare(self):
        export.DATA.mkdir(mode=0o700, exist_ok=True)
        self.directory.mkdir(mode=0o700, exist_ok=True)
        with export.locked("dev") as directory:
            setup.prepare_dev(directory, KEY, SESSION)

    def finish(self, code=CODE, request=SESSION):
        with patch.object(setup.sys, "stdin", io.StringIO(code + "\r\n")):
            with export.locked("dev") as directory:
                setup.finish_dev(directory, request)

    def test_roundtrip_proof_only_over_stdin(self):
        self.prepare()
        self.assertFalse(self.path.exists())
        self.assertEqual(self.document.call_args.args[1], f"dealdo-dev-{SESSION}.txt.age")
        self.assertEqual(setup.PENDING.stat().st_mode & 0o777, 0o600)
        pending = setup.PENDING.read_text()
        self.finish()
        self.assertEqual(export.load_config(self.directory)["forum"], BINDING)
        self.assertFalse(setup.PENDING.exists())
        self.assertFalse((self.directory / "telegram.token").exists())
        for value in (CODE, "dummy-token"):
            self.assertNotIn(value, self.out.getvalue()+pending+self.path.read_text())
        with self.assertRaises(FileNotFoundError):
            self.finish()

    def test_wrong_code_consumes_attempt_unrelated_session_does_not(self):
        self.prepare()
        with self.assertRaises(ValueError):
            self.finish(request="f"*32)
        with self.assertRaises(ValueError):
            self.finish("00000000")
        self.assertFalse(setup.PENDING.exists())
        self.assertFalse(self.path.exists())

    def test_no_redirect_at_approval(self):
        self.prepare()
        self.settings.return_value = (dict(BINDING, chat_id=-56), "dummy-token")
        with self.assertRaises(ValueError):
            self.finish()
        self.assertFalse(self.path.exists())

    def test_stale_or_changed_deployment(self):
        self.prepare()
        with patch.object(setup.time, "time", return_value=setup.time.time()+901), self.assertRaises(ValueError):
            self.finish()
        self.prepare()
        setup.TREE.write_text("2"*40)
        with self.assertRaises(ValueError):
            self.finish()
        self.assertFalse(self.path.exists())

    def test_no_overwriting_private_receiver(self):
        self.prepare()
        old = dict(telegram=True, recipient=KEY, telegram_user_id=4444, bot_id=1234567, start="2026-01-01")
        export.write_json(self.path, old)
        with self.assertRaises(SystemExit):
            self.finish()
        self.assertEqual(json.loads(self.path.read_text()), old)
        self.document.assert_called_once()

    def test_document_failure_left_disabled(self):
        self.document.return_value = False
        with self.assertRaises(ValueError):
            self.prepare()
        self.assertFalse(self.path.exists())
        self.assertFalse(setup.PENDING.exists())
