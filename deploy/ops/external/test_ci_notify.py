"""Exercise the trusted workflow body offline, without credentials or network."""
import json
from pathlib import Path
import textwrap
import unittest
from unittest.mock import patch, MagicMock

WORKFLOWS = Path(__file__).resolve().parents[3] / ".github/workflows"
NOTIFY = WORKFLOWS / "ci-notify.yml"


@unittest.skipUnless(NOTIFY.exists(), "requires a full checkout")
class CiNotifyTests(unittest.TestCase):
    def setUp(self):
        self.body = NOTIFY.read_text()
        script = textwrap.dedent(self.body.split("        run: |\n", 1)[1])
        self.assertNotIn("${{", script)
        self.mod = {"__name__": "ci_notify"}
        exec(compile(script, str(NOTIFY), "exec"), self.mod)
        self.run_info = dict(id=14, run_attempt=1, head_branch="feature/4-test",
                             head_repository={"id": 42}, head_sha="a" * 40,
                             path=".github/workflows/ci.yml", conclusion="failure",
                             event="pull_request", pull_requests=[{"number": 123}],
                             created_at="2027-01-02T00:00:00Z", updated_at="2027-01-02T00:15:00Z")
        self.mod["api"] = lambda path: {}

    def test_isolated_privileges_and_status_names(self):
        self.assertNotIn("uses:", self.body)
        self.assertIn("permissions: { actions: read }", self.body)
        ci = (WORKFLOWS / "ci.yml").read_text()
        self.assertNotIn("secrets.", ci)
        self.assertIn("branches-ignore: [dev, main]", ci)
        for job in self.mod["CHECKS"]:
            self.assertIn(f"'branch / {job}' || '{job}'", ci)

    def test_untrusted_fields_and_attempt(self):
        def api(path):
            self.assertEqual(path, "runs/14/attempts/2/jobs?per_page=100")
            return dict(jobs=[dict(name="branch / backend", conclusion="failure"),
                              dict(name="frontend", conclusion="success"),
                              dict(name="untrusted", conclusion="failure")])
        self.mod["api"] = api
        msg = self.mod["message"](dict(self.run_info, run_attempt=2, head_branch="untrusted.com",
                                       display_title="untrusted", html_url="untrusted"))
        for part in ("PR #123", "backend", "aaaaaaaaaaaa", "github.com/vova1001/Reklama/actions/runs/14"):
            self.assertIn(part, msg)
        self.assertNotIn("untrusted", msg)
        self.assertNotIn("frontend", msg)

    def test_filter_and_missing_api(self):
        for extra in (dict(conclusion="success"), dict(conclusion="cancelled"),
                      dict(event="push", head_branch="dev"), dict(event="push", head_branch="main"),
                      dict(event="workflow_run"), dict(path=".github/workflows/other.yml")):
            self.assertIsNone(self.mod["message"](dict(self.run_info, **extra)))
        msg = self.mod["message"](dict(self.run_info, event="push", pull_requests=[]))
        self.assertIn("push", msg)
        self.assertIn("feature/4-test", msg)

    def test_deduplicate_only_same_checks_and_repo(self):
        prior = dict(self.run_info, id=12, event="push")
        jobs = {"12": "branch / backend", "14": "backend"}
        def api(path):
            if path.startswith("workflows/"):
                return dict(workflow_runs=[prior])
            return dict(jobs=[dict(name=jobs[path.split("/")[1]], conclusion="failure")])
        self.mod["api"] = api
        self.assertIsNone(self.mod["message"](self.run_info))
        self.assertIsNotNone(self.mod["message"](dict(self.run_info, run_attempt=2)))
        prior["head_repository"] = {"id": 55}
        self.assertIsNotNone(self.mod["message"](self.run_info))
        prior["head_repository"] = {"id": 42}
        jobs["14"] = "e2e"
        self.assertIsNotNone(self.mod["message"](self.run_info))

    def test_telegram_requires_deployments_topic_and_ok_response(self):
        c = MagicMock()
        response = c.getresponse.return_value
        response.status = 200
        response.read.return_value = b'{"ok":true}'
        env = dict(BOT_TOKEN="123456:example", CHAT="-10001", TOPIC="")
        with patch("http.client.HTTPSConnection", return_value=c) as connect, patch.dict("os.environ", env):
            with self.assertRaises(ValueError):
                self.mod["send"]("test")
            connect.assert_not_called()
            with patch.dict("os.environ", TOPIC="4"):
                self.mod["send"]("test")
                connect.assert_called_once_with("api.telegram.org", timeout=10)
                data = json.loads(c.request.call_args.kwargs["body"])
                self.assertEqual(data["message_thread_id"], 4)
                self.assertEqual(data["chat_id"], "-10001")
                response.read.return_value = b'{"ok":false}'
                with self.assertRaises(ValueError):
                    self.mod["send"]("test")
