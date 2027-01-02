"""Run both SSH login paths against a fake gh with no network or credentials."""
import json
import os
from pathlib import Path
import pty
import shutil
import subprocess
import tempfile
import unittest

from telegram_send import TOPICS


HERE = Path(__file__).resolve().parent
REPO = "vova1001/Reklama"

FAKE_GH = r'''#!/usr/bin/env bash
set -eu
[[ "$GH_CONFIG_DIR" == "$TEST"/dealdo-gh.* && "$HOME" == "$GH_CONFIG_DIR" && -d "$HOME" ]]
[[ "$GH_HOST" == github.com && ! -v GH_TOKEN && ! -v GITHUB_TOKEN && ! -v GH_DEBUG && ! -v DEBUG ]]
echo "$*" >>"$TEST/calls"
case "$1 $2" in
  'auth login')
    if [[ $AUTO == yes ]]; then
      [[ ! -t 0 ]] && ! read -r input || exit 5
    else
      [[ -t 0 ]] || exit 5
    fi
    touch "$GH_CONFIG_DIR/hosts.yml"
    [[ $FAIL != auth ]]
    ;;
  'api repos/vova1001/Reklama')
    case "$4" in
      .permissions.admin) if [[ $FAIL == admin ]]; then echo false; else echo true; fi ;;
      .default_branch) echo example-default ;;
      *) exit 6 ;;
    esac
    ;;
  'secret set')
    [[ ! -t 0 ]]
    case "$3" in
      UPTIME_CHAT_ID) cmp -s - telegram.chat ;;
      UPTIME_BOT_TOKEN) cmp -s - telegram.token && [[ $FAIL != secret ]] || exit 7 ;;
      *) exit 6 ;;
    esac
    ;;
  'variable set') ;;
  'workflow run') [[ $FAIL != test ]] ;;
  *) exit 6 ;;
esac
'''


class GithubAlertsTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = root = Path(tmp.name)
        (root / "gh").write_text(FAKE_GH)
        (root / "gh").chmod(0o700)
        shutil.copyfile(HERE / "telegram_send.py", root / "telegram_send.py")
        (root / "telegram.topics").write_text(json.dumps(dict(zip(TOPICS, range(1, 9)))))
        (root / "telegram.chat").write_text("-100012345")
        (root / "telegram.token").write_text("123456:example-token")
        script = (HERE / "github-alerts.sh").read_text()
        self.script = root / "run.sh"
        self.script.write_text(script.replace("/opt/reklama/ops", '"$TEST"')
                               .replace("/run/dealdo-gh.", '"$TEST"/dealdo-gh.')
                               .replace("$EUID == 0", f"$EUID == {os.geteuid()}"))

    def invoke(self, *args, answers="", fail="", ok=True):
        env = dict(PATH=f"{self.root}:/usr/bin:/bin", TEST=str(self.root), FAIL=fail,
                   AUTO="yes" if args else "no", GH_TOKEN="example", GITHUB_TOKEN="example",
                   GH_DEBUG="api", DEBUG="api")
        calls = self.root / "calls"
        calls.write_text("")
        master, slave = pty.openpty()
        try:
            if answers:
                os.write(master, answers.encode())
            result = subprocess.run(["bash", self.script, *args], env=env, text=True, timeout=8,
                                    stdin=slave, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        finally:
            os.close(slave)
            os.close(master)
        self.assertEqual(result.returncode == 0, ok, result.stdout)
        self.assertFalse(list(self.root.glob("dealdo-gh.*")))
        for value in ("123456:example-token", "-100012345"):
            self.assertNotIn(value, result.stdout + calls.read_text())
        if args:
            self.assertNotIn("[y/N]", result.stdout)
        return calls.read_text().splitlines()

    def test_auto_device_flow_and_exact_commands(self):
        calls = self.invoke("--dev-auto")
        self.assertEqual(calls, [
            "auth login --hostname github.com --web --git-protocol https --insecure-storage",
            f"api repos/{REPO} --jq .permissions.admin",
            f"api repos/{REPO} --jq .default_branch",
            f"variable set TG_TOPIC_DEV -R {REPO} --body 3",
            f"variable set TG_TOPIC_CRITICAL -R {REPO} --body 1",
            f"variable set TG_TOPIC_DEPLOY -R {REPO} --body 4",
            f"secret set UPTIME_CHAT_ID -R {REPO}",
            f"secret set UPTIME_BOT_TOKEN -R {REPO}",
            f"variable set UPTIME_GRAFANA -R {REPO} --body true",
            f"workflow run availability.yml -R {REPO} --ref example-default -f test_notifications=true",
        ])

    def test_failures_stop_without_leaving_auth(self):
        for fail in ("auth", "admin", "secret", "test"):
            with self.subTest(fail=fail):
                calls = self.invoke("--dev-auto", fail=fail, ok=False)
                if fail in ("auth", "admin"):
                    self.assertFalse(any(" set " in line for line in calls))
                if fail != "test":
                    self.assertFalse(any("workflow run" in line for line in calls))

    def test_manual_choices_and_invalid_args(self):
        self.assertEqual(len(self.invoke(answers="n\n")), 3)
        self.assertEqual(len(self.invoke(answers="y\nn\n")), 9)
        self.assertEqual(len(self.invoke(answers="y\ny\n")), 10)
        self.assertEqual(self.invoke("--prod-auto", ok=False), [])
        self.assertEqual(self.invoke("--dev-auto", "--ignored", ok=False), [])
