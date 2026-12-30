"""Check order, error propagation, no interactive decisions and DEV-only scope."""
import os
from pathlib import Path
import pty
import subprocess
import tempfile
import unittest


class ProfileTest(unittest.TestCase):
    def invoke(self, active=False, fail="", finish=False):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ("gh", "age", "restic", "rclone", "python3", "systemctl", "bash"):
                exe = root / name
                exe.write_text('''#!/bin/bash
set -eu
echo "${0##*/} $*" >> "$TEST/calls"
if [[ $1 == is-active ]]; then [[ $ACTIVE == yes ]]; exit; fi
if [[ $1 == activity/setup.sh ]]; then read -r code; [[ $code == "12345678" ]]; fi
[[ $1 != "$FAIL" ]]
''')
                exe.chmod(0o700)
            (root / "data").mkdir()
            script = "finish-dev.sh" if finish else "auto-dev.sh"
            data = (Path(__file__).parent / script).read_text()
            (root / script).write_text(data.replace("/opt/reklama/ops", tmp)
                                       .replace("$EUID == 0", f"$EUID == {os.geteuid()}"))
            env = dict(PATH=f"{tmp}:/usr/bin:/bin", TEST=tmp, ACTIVE="yes" if active else "no", FAIL=fail)
            pair = ["a"*32] if finish else ["age1"+"r"*58, "a"*32]
            master, slave = pty.openpty()
            try:
                opts = dict(input="12345678\n") if finish else dict(stdin=slave)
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

    def test_finish(self):
        code, calls = self.invoke(finish=True)
        self.assertEqual(code, 0)
        self.assertIn("activity/setup.sh dev forum-finish", calls)
        self.assertIn("verify.sh", calls)
        self.assertNotIn("12345678", calls)
