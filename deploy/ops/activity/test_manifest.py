import os
from pathlib import Path
import pty
import runpy
import shutil
import subprocess
import tempfile
import unittest

import manifest

HERE = Path(__file__).resolve().parent
RELEASE = (HERE.parents[1] / "release.yml").read_text()
SENTRY = runpy.run_path(str(HERE.parent / "sentry-mount.py"))["render"]


class ManifestTests(unittest.TestCase):
    def test_roundtrip_with_sentry_in_either_order(self):
        for source in (RELEASE, SENTRY(RELEASE, True)):
            enabled = manifest.render(source, True)
            self.assertEqual(enabled.count(manifest.FLAG), 1)
            self.assertEqual(manifest.render(enabled, True), enabled)
            self.assertEqual(manifest.render(enabled, False), source)
            self.assertEqual(SENTRY(enabled, False), manifest.render(RELEASE, True))

    def test_reject_custom_settings(self):
        for value in (RELEASE.replace("  backend:", "  other:"),
                      RELEASE.replace("REDIS_URL", "UNKNOWN"),
                      RELEASE + "\n  backend:\n",
                      RELEASE.replace("REDIS_URL", "DEALDO_ACTIVITY_ENABLED")):
            with self.assertRaises(ValueError):
                manifest.render(value, True)
        env = {manifest.FLAG: "true", "DATABASE_URL": "postgres://ohvat:test@db:5432/ohvat?host=other"}
        with self.assertRaises(ValueError):
            manifest.check({"services": {"backend": {"environment": env}}}, True)


# Run the actual shell logic in an isolated tree with stubbed host commands.
STUB = r'''#!/usr/bin/env bash
set -eu
name=${0##*/}
echo "$name $*" >>"$TEST/calls"
case "$name $*" in
  systemctl\ is-active*|systemctl\ is-enabled*) test -e "$TEST/enabled" ;;
  systemctl\ enable*) touch "$TEST/enabled"; [[ $FAIL != timer ]] ;;
  systemctl\ disable*) rm -f "$TEST/enabled" ;;
  docker\ inspect*) echo "$BACK_IMAGE" ;;
  docker\ exec*) grep 'FROM public.user_activity' >/dev/null && [[ $FAIL != schema ]] ;;
  docker\ logs*) echo 'sensitive log'; [[ $FAIL != unsupported ]] && echo '{"msg":"Activity journal enabled"}' ;;
  docker\ compose*' config --format json')
    flag=false
    if grep -q 'DEALDO_ACTIVITY_ENABLED' "$7"; then flag=true; fi
    echo '{"services":{"backend":{"environment":{"DATABASE_URL":"postgres://ohvat:sensitive@db:5432/ohvat","DEALDO_ACTIVITY_ENABLED":"'"$flag"'"}}}}'
    ;;
  curl*) if [[ $FAIL == health ]] && grep -q DEALDO_ACTIVITY_ENABLED deploy/release.yml; then exit 1; fi ;;
esac
'''


class SetupTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = root = Path(temp.name)
        here = root / "ops/activity"
        here.mkdir(parents=True)
        (root / "units").mkdir()
        for name in ("manifest.py", "dealdo-activity@.timer", "dealdo-activity@.service"):
            shutil.copyfile(HERE / name, here / name)
        self.script = here / "setup.sh"
        script = (HERE / "setup.sh").read_text()
        self.script.write_text(script.replace("root=/opt/reklama", f"root={root}")
                               .replace("units=/etc/systemd/system", f"units={root}/units")
                               .replace("$EUID == 0", f"$EUID == {os.geteuid()}"))
        (here / "setup.py").write_text(
            "import os, sys, pathlib\n"
            "pathlib.Path(os.environ['TEST'], 'wizard').write_text(' '.join(sys.argv[1:]))\n"
            "sys.exit(int(os.environ['FAIL']=='wizard'))\n")
        for cmd in ("docker", "age", "curl", "systemctl"):
            (root / cmd).write_text(STUB)
            (root / cmd).chmod(0o700)
        tree = "a" * 40
        (root / "ops/installed-tree").write_text(tree)
        self.before = SENTRY(RELEASE, True)
        for stage in ("dev", "prod"):
            base = root / stage
            (base / "deploy").mkdir(parents=True)
            (base / "deploy/release.yml").write_text(self.before)
            (base / "deploy/storage.yml").touch()
            (base / ".env").write_text("sensitive")
            (base / "current").write_text(tree + "".join(
                f" ghcr.io/vova1001/reklama-{part}@sha256:" + "a" * 64 for part in ("backend", "frontend")
            ) + "\n")

    def invoke(self, *args, fail="", ok=True, tty=False):
        env = dict(PATH=f"{self.root}:/usr/bin:/bin", TEST=str(self.root), FAIL=fail)
        if tty:
            master, slave = pty.openpty()
        try:
            result = subprocess.run(["bash", self.script, *args], env=env, text=True, timeout=10,
                                    stdin=slave if tty else subprocess.DEVNULL,
                                    stdout=slave if tty else subprocess.PIPE, stderr=subprocess.STDOUT)
        finally:
            if tty:
                os.close(master)
                os.close(slave)
        self.assertNotIn("sensitive", result.stdout or "")
        self.assertEqual(result.returncode == 0, ok, result.stdout)
        return (self.root / args[0] / "deploy/release.yml").read_text()

    def test_enable_disable_and_require_explicit_repair(self):
        enabled = self.invoke("dev")
        self.assertEqual(enabled, manifest.render(self.before, True))
        self.assertTrue((self.root / "enabled").exists())
        self.assertEqual(self.invoke("dev", ok=False), enabled)
        self.assertEqual(self.invoke("dev", "disable"), self.before)
        self.assertFalse((self.root / "enabled").exists())
        calls = (self.root / "calls").read_text()
        self.assertIn("-f deploy/dev-vps.yml -f deploy/storage.yml", calls)
        self.assertIn("exec -T gateway nginx -s reload", calls)
        self.assertIn("127.0.0.1:18180/healthz", calls)
        self.assertIn("127.0.0.1:18080/healthz", calls)
        self.assertNotIn("prod", calls.replace("docker-compose.prod.yml", ""))

    def test_prod_requires_accepted_release_and_uses_own_port(self):
        self.invoke("prod")
        calls = (self.root / "calls").read_text()
        self.assertIn("127.0.0.1:28180/healthz", calls)
        self.assertNotIn("dev-vps", calls)
        self.assertNotIn("nginx", calls)
        self.invoke("prod", "disable")
        (self.root / "prod/current").unlink()
        self.assertEqual(self.invoke("prod", ok=False), self.before)

    def test_forum_must_be_explicit_and_runs_the_same_release_checks(self):
        for env in ("dev", "prod"):
            self.assertEqual(self.invoke(env, "unknown", ok=False), self.before)
            self.assertEqual(self.invoke(env, "forum", fail="schema", ok=False), self.before)
            self.assertEqual(self.invoke(env, "forum"), manifest.render(self.before, True))
            self.assertEqual((self.root / "wizard").read_text(), f"{env} forum")
            self.assertEqual(self.invoke(env, "disable"), self.before)

    def test_prod_forum_vps_only_after_release_from_terminal(self):
        args = ("prod", "forum-vps")
        self.invoke(*args, ok=False)
        self.invoke("prod", "forum-finish", "a" * 32, ok=False)
        self.assertFalse((self.root / "wizard").exists())
        self.assertEqual(self.invoke(*args, tty=True), manifest.render(self.before, True))
        self.assertEqual((self.root / "wizard").read_text(), "prod forum-vps")
        self.assertEqual(self.invoke("prod", "disable"), self.before)
        (self.root / "wizard").unlink()
        (self.root / "prod/current").unlink()
        self.assertEqual(self.invoke(*args, tty=True, ok=False), self.before)
        self.assertFalse((self.root / "wizard").exists())

    def test_preflight_refusal_and_rollback(self):
        for fail in ("schema", "wizard", "health", "unsupported", "timer"):
            with self.subTest(fail=fail):
                (self.root / "calls").write_text("")
                self.assertEqual(self.invoke("dev", fail=fail, ok=False), self.before)
                self.assertFalse((self.root / "enabled").exists())
                calls = (self.root / "calls").read_text()
                self.assertEqual(calls.count("--force-recreate backend"), 0 if fail in ("schema", "wizard") else 2)


if __name__ == "__main__":
    unittest.main()
