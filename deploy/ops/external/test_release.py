"""Rehearse release.sh locally with stub containers, health checks and backups."""
from pathlib import Path
import subprocess
import tempfile
import unittest

RELEASE = Path(__file__).resolve().parents[2] / "release.sh"
TREE = "a" * 40
IMAGE = "ghcr.io/vova1001/reklama-{}@sha256:"


def current(digit):
    return f"{TREE} " + " ".join(IMAGE.format(part) + digit * 64 for part in ("backend", "frontend")) + "\n"


STUBS = r"""
docker() {
  case "$1" in
    login) read -r ignored ;;
    pull) return 0 ;;
    image) printf '%s@sha256:%s\n' "${!#%:sha-*}" "$NEW_DIGEST" ;;
    compose)
      if [[ $BACK_IMAGE == *"$NEW_DIGEST" ]]; then
        [[ $SCENARIO == accepted ]]
      else
        [[ $SCENARIO == restored ]]
      fi ;;
    *) return 1 ;;
  esac
}
curl() { return 0; }
"""


@unittest.skipUnless(RELEASE.is_file(), "requires the full checkout")
class ReleaseTest(unittest.TestCase):
    def rehearse(self, stage, scenario, expected):
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            (root / "dev").mkdir()
            (root / "prod/deploy").mkdir(parents=True)
            (root / "prod/deploy/preflight-backup.sh").write_text("exit 0\n")
            (root / "dev/current").write_text(current("1"))
            accepted = root / stage / "current"
            if scenario != "first":
                accepted.write_text(current("2"))
            else:
                accepted.unlink(missing_ok=True)
            script = RELEASE.read_text().replace("/opt/reklama", "$RELEASE_TEST_ROOT")
            result = subprocess.run(
                ["bash", "-c", STUBS + script, "release.sh", stage],
                input="actor\nfake\n", text=True, capture_output=True, timeout=10,
                env={"RELEASE_TEST_ROOT": work, "SCENARIO": scenario, "NEW_DIGEST": "1" * 64,
                     "SSH_ORIGINAL_COMMAND": f"release {TREE} {TREE}"},
            )
            self.assertEqual(result.returncode, expected, result.stderr)
            if scenario == "first":
                self.assertFalse(accepted.exists())
            else:
                self.assertEqual(accepted.read_text(), current("1" if expected == 0 else "2"))

    def test_release_status_and_accepted_images(self):
        for stage in ("dev", "prod"):
            for scenario, code in (("accepted", 0), ("first", 1), ("restored", 42), ("broken", 43)):
                with self.subTest(stage=stage, scenario=scenario):
                    self.rehearse(stage, scenario, code)
