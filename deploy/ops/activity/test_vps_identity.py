"""No access to the live VPS identity, bot or activity data."""
from contextlib import redirect_stdout, redirect_stderr
import io
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import export
import vps_identity as vps


PUBLIC = "age1" + "r" * 58


class VPSIdentityTests(unittest.TestCase):
    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        self.key = root / "keys" / "dev.key"
        self.enterContext(patch.object(vps, "KEYS", self.key.parent))
        self.enterContext(patch.object(export, "DATA", root / "activity"))
        export.DATA.mkdir(mode=0o700)
        (export.DATA / "dev").mkdir(mode=0o700)
        self.directory = self.enterContext(export.locked("dev"))
        self.output = self.enterContext(redirect_stdout(io.StringIO()))
        self.enterContext(redirect_stderr(self.output))

    def test_requires_fresh_dev_state(self):
        with self.assertRaises((ValueError, FileNotFoundError)):
            vps.recipient(self.directory)
        with self.assertRaises(ValueError):
            vps.recipient(export.DATA / "other", create=True)
        for name in ("telegram.token", "2026-01-01", "config.json"):
            (self.directory / name).mkdir()
            with self.assertRaises(ValueError):
                vps.recipient(self.directory, create=True)
            (self.directory / name).rmdir()
        export.write_json(self.directory / "config.json",
                          dict(recipient=PUBLIC, telegram=False, start="2026-01-01"))
        with self.assertRaises((ValueError, FileNotFoundError)):
            vps.recipient(self.directory, create=True)
        self.assertFalse(self.key.parent.exists())

    def test_refuse_substitution_and_insecure_files(self):
        self.key.parent.mkdir(mode=0o700)
        self.key.symlink_to(self.key.parent / "missing")
        with self.assertRaises((ValueError, FileNotFoundError)):
            vps.recipient(self.directory, create=True)
        self.key.unlink()
        self.key.write_text("original")
        self.key.chmod(0o644)
        with self.assertRaises(ValueError):
            vps.recipient(self.directory, create=True)
        self.key.chmod(0o600)
        export.write_json(self.directory / "config.json",
                          dict(recipient=PUBLIC, telegram=False, start="2026-01-01"))
        with patch.object(vps, "_public", return_value="age1" + "s"*58), self.assertRaises(ValueError):
            vps.recipient(self.directory, create=True)
        self.assertEqual(self.key.read_text(), "original")

    def test_prod_key_is_independent_and_cannot_replace_missing_recipient(self):
        self.key.parent.mkdir(mode=0o700)
        self.key.write_bytes(b"untouched-dev")
        self.key.chmod(0o600)
        prod = self.key.parent / "prod.key"
        (export.DATA / "prod").mkdir(mode=0o700)
        with export.locked("prod") as directory:
            def generate(*args, stdout, **kwargs):
                stdout.write(b"only-for-prod")
            with patch.object(subprocess, "run", generate), patch.object(vps, "_public", return_value=PUBLIC):
                self.assertEqual(vps.recipient(directory, create=True), PUBLIC)
            self.assertEqual(prod.read_bytes(), b"only-for-prod")
            self.assertEqual(self.key.read_bytes(), b"untouched-dev")
            export.write_json(directory / "config.json",
                              dict(recipient=PUBLIC, telegram=False, start="2026-01-01"))
            prod.unlink()
            with self.assertRaises(ValueError):
                vps.recipient(directory, create=True)
            self.assertFalse(prod.exists())

    def test_atomic_no_replace(self):
        def generate(*args, stdout, **kwargs):
            stdout.write(b"dummy")
            self.key.touch(mode=0o600)
        with patch.object(subprocess, "run", generate), patch.object(vps, "_public", return_value=PUBLIC):
            with self.assertRaises(FileExistsError):
                vps.recipient(self.directory, create=True)
        self.assertEqual(self.key.read_bytes(), b"")
        self.assertEqual(list(self.key.parent.iterdir()), [self.key])

    @unittest.skipUnless(all(shutil.which(x, path=export.ENV["PATH"]) for x in ("age", "age-keygen")),
                         "age required")
    def test_real_age_roundtrip(self):
        public = vps.recipient(self.directory, create=True)
        export.private(self.key.parent, True)
        inode = export.private(self.key).st_ino
        export.write_json(self.directory / "config.json",
                          dict(recipient=public, telegram=False, start="2026-01-01"))
        self.assertEqual(vps.recipient(self.directory, create=True), public)
        self.assertEqual(vps.recipient(self.directory), public)
        self.assertEqual(self.key.stat().st_ino, inode)
        expected = b"demo-only\n"
        cipher = subprocess.run(["age", "-r", public], input=expected, env=export.ENV,
                                capture_output=True, check=True, timeout=15).stdout
        vps.verify("dev", cipher, expected)
        with self.assertRaises(ValueError):
            vps.verify("dev", cipher, b"different")
        with self.assertRaises(subprocess.CalledProcessError):
            vps.verify("dev", cipher[:-1], expected)
        (export.DATA / "prod").mkdir(mode=0o700)
        with export.locked("prod") as directory:
            prod = vps.recipient(directory, create=True)
            self.assertNotEqual(prod, public)
            prod_cipher = subprocess.run(["age", "-r", prod], input=expected, env=export.ENV,
                                         capture_output=True, check=True, timeout=15).stdout
            vps.verify("prod", prod_cipher, expected)
            with self.assertRaises(subprocess.CalledProcessError):
                vps.verify("dev", prod_cipher, expected)
            with self.assertRaises(subprocess.CalledProcessError):
                vps.verify("prod", cipher, expected)
            self.assertEqual(vps.recipient(self.directory), public)
        self.assertEqual(self.output.getvalue(), "")
