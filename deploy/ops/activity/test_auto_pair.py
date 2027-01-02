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
        self.enterContext(patch.object(setup, "PROD_RELEASE", base / "prod-current"))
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

    def vps(self, *args):
        with patch.object(setup.sys.stdin, "isatty", return_value=True), \
                patch.object(setup.sys.stdout, "isatty", return_value=True), \
                patch.object(setup, "os", wraps=setup.os) as setup_os, \
                patch.object(setup.secrets, "token_hex", return_value="sample"):
            setup_os.geteuid.return_value = 0
            setup.setup(*args)

    def test_vps_no_interactive_proof_or_pending_file(self):
        with patch.object(setup.vps_identity, "recipient", return_value=KEY) as key, \
                patch.object(setup.vps_identity, "verify") as verify:
            self.vps("key-vps")
            key.assert_called_once_with(self.directory, create=True)
            self.vps("check-vps")
            verify.assert_called_once_with("dev", b"encrypted", b"sample\n")
            self.document.assert_not_called()
            self.assertFalse(self.path.exists())
            self.vps("dev", "forum-vps")
            self.assertEqual(self.document.call_args.args[:3], (BINDING, "dealdo-dev-vps-check.txt.age", b"encrypted"))
            self.assertEqual(export.load_config(self.directory)["forum"], BINDING)
            self.assertFalse(setup.PENDING.exists())
            self.assertNotIn("sample", self.out.getvalue())
            self.assertNotIn("dummy-token", self.out.getvalue())

    def test_vps_rejects_unreleased_prod_and_failed_decryption(self):
        with patch.object(setup.vps_identity, "recipient", return_value=KEY) as key, \
                patch.object(setup.vps_identity, "verify", side_effect=ValueError):
            with self.assertRaises(ValueError):
                self.vps("prod", "forum-vps")
            setup.PROD_RELEASE.write_text("invalid")
            with self.assertRaises(ValueError):
                self.vps("prod", "forum-vps")
            self.assertFalse((export.DATA / "prod").exists())
            key.assert_not_called()
            with self.assertRaises(ValueError):
                self.vps("dev", "forum-vps")
            self.document.assert_not_called()
            self.assertFalse(self.path.exists())

    def test_prod_vps_preserves_binding_and_rejects_two_ssh(self):
        setup.PROD_RELEASE.write_text("a" * 40 + "".join(
            f" ghcr.io/vova1001/reklama-{part}@sha256:" + "a" * 64 for part in ("backend", "frontend")
        ) + "\n")
        prod = export.DATA / "prod"
        binding = dict(BINDING, env="prod")
        self.settings.return_value = (binding, "dummy-token")
        with patch.object(setup.vps_identity, "recipient", return_value=KEY) as key, \
                patch.object(setup.vps_identity, "verify") as verify:
            self.vps("prod", "forum-vps")
            key.assert_any_call(prod, create=True)
            verify.assert_called_once_with("prod", b"encrypted", b"sample\n")
            self.assertEqual(self.document.call_args.args[:3], (binding, "dealdo-prod-vps-check.txt.age", b"encrypted"))
            self.assertEqual(export.load_config(prod)["forum"], binding)
            config = export.load_config(prod)
            config["start"] = "2026-01-01"
            export.write_json(prod / "config.json", config)
            self.vps("prod", "forum-vps")
            self.assertEqual(export.load_config(prod), config)
            self.settings.return_value = (dict(binding, chat_id=-112233), "dummy-token")
            with self.assertRaises(SystemExit):
                self.vps("prod", "forum-vps")
            self.assertEqual(export.load_config(prod), config)
            self.assertEqual(self.document.call_count, 2)
            with self.assertRaises(ValueError):
                setup.prepare_dev(prod, KEY, SESSION)
            with self.assertRaises(ValueError):
                self.vps("prod", "forum-finish", SESSION)
            self.assertFalse(self.directory.exists())
            self.assertFalse(setup.PENDING.exists())

    def test_vps_no_activation_after_failed_upload_or_changed_group(self):
        with patch.object(setup.vps_identity, "recipient", return_value=KEY), \
                patch.object(setup.vps_identity, "verify"):
            self.document.return_value = False
            with self.assertRaises(ValueError):
                self.vps("dev", "forum-vps")
            self.document.return_value = True
            self.settings.side_effect = [(BINDING, "token"), (dict(BINDING, chat_id=-42), "token")]
            with self.assertRaises(ValueError):
                self.vps("dev", "forum-vps")
            self.assertFalse(self.path.exists())
