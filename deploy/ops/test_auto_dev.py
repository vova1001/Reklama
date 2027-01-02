"""Check order, error propagation, no interactive decisions and DEV-only scope."""
import os
from pathlib import Path
import pty
import subprocess
import tempfile
import unittest


class ProfileTest(unittest.TestCase):
    def invoke(self, active=False, fail="", finish=False, args=None, tty=True):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ("gh", "age", "age-keygen", "apt-get", "restic", "rclone", "python3", "systemctl", "bash"):
                exe = root / name
                exe.write_text('''#!/bin/bash
set -eu
echo "${0##*/} $*" >> "$TEST/calls"
if [[ $1 == is-active ]]; then [[ $ACTIVE == yes ]]; exit; fi
if [[ $1 == activity/setup.sh && $3 == forum-finish ]]; then read -r code; [[ $code == "12345678" ]]; fi
if [[ -n $FAIL && ( $1 == "$FAIL" || ${3:-} == "$FAIL" ) ]]; then exit 1; fi
''')
                exe.chmod(0o700)
            (root / "data").mkdir()
            script = "finish-dev.sh" if finish else "auto-dev.sh"
            data = (Path(__file__).parent / script).read_text()
            (root / script).write_text(data.replace("/opt/reklama/ops", tmp)
                                       .replace("$EUID == 0", f"$EUID == {os.geteuid()}"))
            env = dict(PATH=f"{tmp}:/usr/bin:/bin", TEST=tmp, ACTIVE="yes" if active else "no", FAIL=fail)
            pair = ["a"*32] if finish else ["age1"+"r"*58, "a"*32]
            if args is not None:
                pair = args
            (root / "calls").touch()
            master, slave = pty.openpty()
            try:
                opts = dict(input="12345678\n") if finish else dict(stdin=slave if tty else subprocess.DEVNULL)
                p = subprocess.run(["/bin/bash",root/script,*pair], stdout=subprocess.PIPE,
                                   stderr=subprocess.STDOUT, text=True, timeout=5, env=env, **opts)
            finally:
                os.close(master)
                os.close(slave)
            self.assertNotIn("[y/N]", p.stdout)
            self.assertNotIn("12345678", p.stdout)
            calls = (root / "calls").read_text()
            self.assertNotIn("prod", calls)
            self.assertNotIn("sentry", calls)
            return p.returncode, calls

    def test_initial_and_resume(self):
        code, calls = self.invoke()
        self.assertEqual(code, 78)
        for expected in ("telegram.sh --forum-auto", "github-alerts.sh --dev-auto", "test-alert.sh",
                         "backup/setup.sh dev local", "start dealdo-report.service", "setup.py prepare-dev"):
            self.assertIn(expected, calls)
        code, calls = self.invoke(active=True)
        self.assertEqual(code, 0)
        self.assertNotIn("prepare-dev", calls)
        self.assertNotIn("backup/setup", calls)
        self.assertIn("check-dev", calls)

    def test_stop_on_failure(self):
        for fail in ("telegram.sh", "github-alerts.sh", "backup/setup.sh", "verify.sh"):
            code, calls = self.invoke(fail=fail)
            self.assertNotIn(code, (0, 78))
            self.assertNotIn("prepare-dev", calls)

    def test_vps_one_session_and_resume(self):
        code, calls = self.invoke(args=["--vps"])
        self.assertEqual(code, 0)
        self.assertEqual(calls.splitlines(), [
            "python3 -B activity/setup.py key-vps",
            "bash telegram.sh --forum-auto",
            "python3 -B activity/setup.py check-vps",
            "bash test-alert.sh",
            "bash github-alerts.sh --dev-auto",
            "systemctl is-active --quiet dealdo-backup@dev.timer",
            "bash backup/setup.sh dev local",
            "bash verify.sh",
            "systemctl start dealdo-report.service",
            "systemctl is-active --quiet dealdo-activity@dev.timer",
            "bash activity/setup.sh dev forum-vps",
            "bash verify.sh",
        ])
        code, calls = self.invoke(active=True, args=["--vps"])
        self.assertEqual(code, 0)
        self.assertIn("key-vps", calls)
        self.assertIn("check-vps", calls)
        self.assertNotIn("activity/setup.sh", calls)
        self.assertNotIn("prepare-dev", calls)
        self.assertNotIn("backup/setup", calls)

    def test_vps_stops_before_external_changes_on_failed_preflight(self):
        for fail, blocked in (("key-vps", "telegram.sh"), ("check-vps", "test-alert.sh"),
                              ("github-alerts.sh", "backup/setup.sh"), ("verify.sh", "forum-vps"),
                              ("forum-vps", "prepare-dev")):
            code, calls = self.invoke(fail=fail, args=["--vps"])
            self.assertEqual(code, 1)
            self.assertNotIn(blocked, calls)

    def test_vps_requires_tty_and_no_other_arguments(self):
        self.assertEqual(self.invoke(args=["--vps"], tty=False), (2, ""))
        self.assertEqual(self.invoke(args=["--vps", "prod"]), (2, ""))

    def test_finish(self):
        code, calls = self.invoke(finish=True)
        self.assertEqual(code, 0)
        self.assertIn("activity/setup.sh dev forum-finish", calls)
        self.assertIn("verify.sh", calls)
        self.assertNotIn("12345678", calls)
