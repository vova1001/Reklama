"""Exercise the Telegram transaction in a disposable TTY without Docker or Telegram."""
import os
from pathlib import Path
import pty
import subprocess
import tempfile
import unittest


class TelegramApplyTest(unittest.TestCase):
    def invoke(self, fail="", previous=True):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        root = Path(work.name)
        (root / "data").mkdir()
        (root / "alerts").mkdir()
        (root / "data/topic-setup.json").write_text("saved")
        files = [root / f"telegram.{name}" for name in ("token", "chat", "topics")]
        if previous:
            for path in files:
                path.write_text("old-" + path.name)

        script = Path(__file__).with_name("telegram.sh").read_text()
        (root / "telegram.sh").write_text(script.replace("/opt/reklama/ops", str(root))
            .replace("/opt/reklama/release.lock", str(root / "release.lock"))
            .replace("$EUID -eq 0", f"$EUID -eq {os.geteuid()}"))
        (root / "telegram_setup.py").write_text("""
from pathlib import Path
import sys
with open("calls", "a") as log:
    print("provision", file=log)
for name in ("telegram.token", "telegram.chat", "telegram.topics"):
    (Path(sys.argv[1]) / name).write_text("new-" + name)
Path("data/topic-setup.json").write_text("provisioned")
""")
        (root / "configure.sh").write_text("""
if test -s telegram.token; then cp telegram.token alerts/token; else rm -f alerts/token; fi
""")
        (root / "sleep").write_text("#!/bin/sh\nexit 0\n")
        (root / "docker").write_text("""#!/bin/bash
set -eu
state=old
if grep -qs '^new-' alerts/token; then state=new; fi
echo "$state $*" >> calls
case "$*" in
  'compose exec -T prometheus promtool check ready --url=http://alertmanager:9093')
    if [[ $FAIL == second ]] && grep -qx provision calls; then exit 1; fi
    [[ $FAIL != dns && ( $FAIL != probe || $state != new ) ]] ;;
  *'alertmanager '*'http://127.0.0.1:9093/-/reload'*)
    [[ $* == *--post-data* && ( $FAIL != reload || $state != new ) ]] ;;
  *'alertmanager '*' /etc/alertmanager/token'*)
    [[ $FAIL != token || $state != new ]] ;;
esac
""")
        for name in ("sleep", "docker"):
            (root / name).chmod(0o700)
        master, slave = pty.openpty()
        try:
            proc = subprocess.run(["bash", "telegram.sh", "--forum-auto"], cwd=root,
                                  stdin=slave, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                  env=dict(PATH=f"{root}:/usr/bin:/bin", FAIL=fail), timeout=8, text=True)
        finally:
            os.close(master)
            os.close(slave)
        calls = (root / "calls").read_text()
        self.assertNotIn("restart", calls)
        self.assertNotIn("prometheus wget", calls)
        self.assertNotIn("new-telegram.token", proc.stdout)
        self.assertEqual(proc.returncode == 0, not fail, proc.stdout + calls)
        self.assertEqual((root / "data/topic-setup.json").read_text(),
                         "saved" if fail == "dns" else "provisioned")
        for path in files:
            if fail and not previous:
                self.assertFalse(path.exists())
            else:
                self.assertEqual(path.read_text(), ("old-" if fail else "new-") + path.name)
        return calls

    def test_hot_reload(self):
        calls = self.invoke(previous=False)
        steps = ["prometheus promtool check ready", "provision", "prometheus promtool check ready", "amtool check-config", "/etc/alertmanager/token",
                 "http://127.0.0.1:9093/-/reload", "prometheus promtool check ready"]
        for step in steps:
            self.assertIn(step, calls)
            calls = calls.split(step, 1)[1]

    def test_dns_failure_prevents_provisioning(self):
        calls = self.invoke("dns")
        self.assertEqual(calls.count("prometheus promtool check ready"), 4)
        self.assertNotIn("provision", calls)

    def test_dns_fails_after_provisioning_before_apply(self):
        calls = self.invoke("second")
        self.assertEqual(calls.count("prometheus promtool check ready"), 5)
        self.assertNotIn("amtool", calls)
        self.assertNotIn("/-/reload", calls)

    def test_restore_and_reload_previous_configuration(self):
        for failure, previous in [("token", True), ("reload", True), ("probe", True), ("probe", False)]:
            with self.subTest(failure=failure, previous=previous):
                calls = self.invoke(failure, previous)
                self.assertRegex(calls, r"old .*127\.0\.0\.1:9093/-/reload")
                if failure == "probe":
                    self.assertEqual(calls.count("new compose exec -T prometheus promtool check ready"), 4)
                self.assertIn("prometheus promtool check ready", calls.rsplit("/-/reload", 1)[1])
