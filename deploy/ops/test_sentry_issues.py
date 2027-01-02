from datetime import datetime, timezone
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlparse

import sentry_issues as issues
from telegram_send import TOPICS

NOW = 1767247200
TOKEN = "fixture_" + "b" * 32
AUTH = {"auth": {"scopes": ["event:read"]}, "user": {"email": "private@example.org"}}
MORE = '<https://other.invalid/>; rel="next"; results="true"; cursor="0:100:0"'


def issue(key="1", first=-60, last=-30, status="unresolved", substatus="new", project="42"):
    def stamp(offset):
        return datetime.fromtimestamp(NOW + offset, timezone.utc).isoformat()
    return dict(id=key, project=dict(id=project), status=status, substatus=substatus,
                firstSeen=stamp(first), lastSeen=stamp(last), title="Private error",
                permalink="https://other.invalid/", assignedTo=dict(email="private@example.org"))


def response(data, links="", status=200):
    obj = Mock(status=status)
    obj.getheader.return_value = links
    obj.read.return_value = json.dumps(data).encode()
    return obj


class TestIssues(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        data = root / "ops/data/sentry-issues"
        data.mkdir(parents=True)
        (root / "ops/telegram.topics").write_text(json.dumps({key: i for i, key in enumerate(TOPICS, 1)}))
        for env, project in (("dev", 42), ("prod", 77)):
            (root / env).mkdir()
            (root / env / "current").touch()
            (root / env / ".sentry-dsn").write_text(f"https://{'a'*32}@o1.ingest.us.sentry.io/{project}\n")
        self.conn = Mock()
        self.sender = Mock(return_value=True)
        for context in (patch.multiple(issues, ROOT=root, DATA=data, send=self.sender),
                        patch.object(issues.http.client, "HTTPSConnection", self.conn),
                        patch.object(issues.getpass, "getpass", return_value=TOKEN),
                        patch.object(issues.time, "time", return_value=NOW)):
            context.start()
            self.addCleanup(context.stop)
        self.config = data / "dev.json"
        self.state = data / "dev.state"

    def api(self, rows):
        self.conn.return_value.getresponse.side_effect = [response(AUTH), response(rows)]

    def enable(self, rows, env="dev", confirm="y"):
        self.api(rows)
        with patch("builtins.input", side_effect=["", confirm]), patch("builtins.print"):
            issues.configure(env, "setup")
        self.sender.assert_not_called()

    def test_explicit_opt_in_and_disable(self):
        self.assertTrue(issues.poll("dev"))
        self.conn.assert_not_called()
        self.enable([issue()], confirm="n")
        self.assertFalse(self.config.exists())
        self.assertFalse(self.state.exists())
        self.enable([issue()])
        self.assertEqual(self.config.stat().st_mode & 0o777, 0o600)
        self.assertEqual(self.state.stat().st_mode & 0o777, 0o600)
        self.assertNotIn(TOKEN, self.state.read_text())
        self.assertNotIn("private", self.state.read_text().lower())
        self.assertNotIn("ingest", self.config.read_text())
        self.api([issue()])
        self.assertTrue(issues.poll("dev"))
        self.sender.assert_not_called()
        with patch("builtins.input", return_value="y"):
            issues.configure("dev", "disable")
        self.assertFalse(self.config.exists())
        self.assertFalse(self.state.exists())

    def test_new_repeated_and_regressed_are_deduplicated(self):
        self.enable([issue(), issue("2", status="resolved")])
        latest = [issue(last=30), issue("2", last=42, substatus="regressed"),
                  issue("3", first=60, last=90), issue("4", first=90, last=99, status="ignored")]
        self.api(latest)
        self.assertTrue(issues.poll("dev"))
        topic, text = self.sender.call_args.args
        self.assertEqual(topic, "sentry")
        self.assertIn("Новые · 1", text)
        self.assertIn("Повторились · 1", text)
        self.assertIn("Вернулись после исправления · 1", text)
        self.assertFalse(self.sender.call_args.kwargs["silent"])
        self.assertIn("https://dealdo-1g.sentry.io/issues/2/", text)
        for secret in ("other.invalid", "private", TOKEN, "/issues/4/"):
            self.assertNotIn(secret, text.lower())
        self.api(latest)
        self.assertTrue(issues.poll("dev"))
        self.sender.assert_called_once()
        self.api([issue("2", last=120, substatus="regressed")])
        self.assertTrue(issues.poll("dev"))
        self.assertIn("Повторились · 1", self.sender.call_args.args[1])
        self.assertTrue(self.sender.call_args.kwargs["silent"])

    def test_prod_filter_and_safe_pagination(self):
        self.enable([], env="prod")
        rows = [issue(str(i), first=10, last=12, project="77") for i in range(1, 21)]
        self.conn.return_value.getresponse.side_effect = [response(AUTH), response(rows, MORE), response(rows)]
        self.assertTrue(issues.poll("prod"))
        for call in self.conn.call_args_list:
            self.assertEqual(call.args[0], "sentry.io")
        method, path = self.conn.return_value.request.call_args.args
        self.assertEqual(method, "GET")
        self.assertEqual(urlparse(path).path, "/api/0/organizations/dealdo-1g/issues/")
        params = parse_qs(urlparse(path).query)
        self.assertEqual(params["project"], ["77"])
        self.assertEqual(params["environment"], ["prod"])
        self.assertEqual(params["cursor"], ["0:100:0"])
        self.assertNotIn(TOKEN, path)
        self.assertNotIn("other.invalid", path)
        text = self.sender.call_args.args[1]
        self.assertIn("PROD", text)
        self.assertIn("Новые · 20", text)
        self.assertEqual(text.count("https://dealdo-1g.sentry.io/issues/"), 2)
        self.assertIn(f"/d/dealdo-http?var-env=prod&from={(NOW-3600)*1000}&to={NOW*1000}", text)
        self.assertFalse(self.sender.call_args.kwargs["silent"])

    def test_refuse_wrong_scopes_redirect_or_project(self):
        responses = self.conn.return_value.getresponse
        for auth in (response({"auth": {"scopes": ["event:read", "event:write"]}}),
                     response({"auth": None}), response(AUTH, status=301)):
            responses.side_effect = [auth]
            with self.assertRaises((ValueError, TypeError)):
                issues.snapshot("dev", dict(org=issues.ORG, token=TOKEN, project="42"))
        for row in (issue(project="77"), issue("1?token=private")):
            with self.assertRaises(ValueError):
                self.enable([row])
        self.assertFalse(self.config.exists())
        self.sender.assert_not_called()

    def test_limit_warns_once_and_never_chases_more_than_three_pages(self):
        self.enable([])
        for _ in range(2):
            pages = [response([issue(str(i), first=1, last=2)], MORE) for i in range(1, 4)]
            self.conn.return_value.getresponse.side_effect = [response(AUTH), *pages]
            self.assertTrue(issues.poll("dev"))
        self.sender.assert_called_once()
        self.assertIn("300 групп", self.sender.call_args.args[1])

    def test_missing_dsn_stops_polling_and_warns(self):
        self.enable([])
        self.conn.reset_mock()
        (issues.ROOT / "dev/.sentry-dsn").unlink()
        self.assertFalse(issues.poll("dev"))
        self.conn.assert_not_called()
        self.sender.assert_called_once()

    def test_wrong_dsn_or_unsafe_org_never_used_for_requests(self):
        for org in ("../", "bad.example", "ok\r\n"):
            with self.assertRaises(ValueError):
                issues.snapshot("dev", dict(org=org, token=TOKEN, project="42"))
        (issues.ROOT / "dev/.sentry-dsn").write_text("https://private@other.invalid/42")
        with self.assertRaises(ValueError):
            issues.snapshot("dev", dict(org=issues.ORG, token=TOKEN, project="42"))
        self.conn.assert_not_called()

    def test_failure_notification_and_recovery(self):
        self.enable([])
        before = self.state.read_text()
        self.conn.return_value.getresponse.side_effect = TimeoutError("private")
        self.assertFalse(issues.poll("dev"))
        os.utime(issues.DATA / "dev.failed", (NOW, NOW))
        self.assertFalse(issues.poll("dev"))
        self.sender.assert_called_once()
        self.assertNotIn("private", self.sender.call_args.args[1])
        self.assertEqual(self.state.read_text(), before)
        os.utime(issues.DATA / "dev.failed", (NOW - 3600, NOW - 3600))
        self.assertFalse(issues.poll("dev"))
        self.assertEqual(self.sender.call_count, 2)
        self.api([])
        self.assertTrue(issues.poll("dev"))
        self.assertIn("восстановлен", self.sender.call_args.args[1])
        self.api([])
        self.assertTrue(issues.poll("dev"))
        self.assertEqual(self.sender.call_count, 3)

    def test_delivery_failure_retries_without_advancing(self):
        self.enable([])
        before = self.state.read_text()
        self.api([issue(first=1, last=2)])
        self.sender.return_value = False
        self.assertFalse(issues.poll("dev"))
        self.assertEqual(self.state.read_text(), before)
        self.sender.return_value = True
        self.api([issue(first=1, last=2)])
        self.assertTrue(issues.poll("dev"))
        self.assertEqual(self.sender.call_count, 2)

    def test_connect_probes_without_consent_prompts_or_consuming_pending_events(self):
        self.api([issue()])
        with patch("builtins.input", side_effect=AssertionError), patch("builtins.print"):
            issues.configure("dev", "connect")
            issues.getpass.getpass.assert_called_once()
            self.assertIn("Sentry · DEV", self.sender.call_args.args[1])
            self.assertEqual(self.sender.call_args.args[0], "sentry")
            self.assertNotIn(TOKEN, self.sender.call_args.args[1])
            config, state = self.config.read_bytes(), self.state.read_bytes()
            later = [issue(last=90)]
            self.api(later)
            issues.configure("dev", "connect")
            issues.getpass.getpass.assert_called_once()
            self.assertEqual((self.config.read_bytes(), self.state.read_bytes()), (config, state))
        self.assertEqual(self.sender.call_count, 2)
        self.api(later)
        self.assertTrue(issues.poll("dev"))
        self.assertIn("Повторились", self.sender.call_args.args[1])

    def test_connect_requires_verified_delivery_and_api(self):
        self.api([])
        self.sender.return_value = False
        with self.assertRaises(SystemExit):
            issues.configure("prod", "connect")
        self.assertIn("Sentry · PROD", self.sender.call_args.args[1])
        self.assertFalse((issues.DATA / "prod.json").exists())
        self.assertFalse((issues.DATA / "prod.state").exists())
        self.conn.return_value.getresponse.side_effect = [response(AUTH), response([], status=403)]
        with self.assertRaises(ValueError):
            issues.configure("dev", "connect")
        self.sender.assert_called_once()
        self.assertFalse(self.config.exists())
        self.assertFalse(self.state.exists())

    def test_refuse_nonprivate_and_linked_token_on_reconnect(self):
        self.enable([])
        self.conn.reset_mock()
        self.config.chmod(0o644)
        with self.assertRaises(ValueError):
            issues.configure("dev", "connect")
        self.config.chmod(0o600)
        self.config.rename(issues.DATA / "prod.json")
        self.config.symlink_to(issues.DATA / "prod.json")
        with self.assertRaises(ValueError):
            issues.configure("dev", "connect")
        self.conn.assert_not_called()
        self.sender.assert_not_called()

    def test_safe_details_only_and_explicit_close(self):
        self.enable([issue("3"), issue("4"), issue("5")])
        go = dict(issue("1", first=5, last=60), title="HTTP 503 GET /api/private?token=" + TOKEN,
                  count="123", level="error")
        js = dict(issue("2", first=3, last=60), metadata={"type": "TypeError", "value": TOKEN},
                  count=12, level="private")
        rows = [go, js, issue("3", status="resolved"), issue("4", status="ignored"),
                dict(issue("5", last=20), count="123" + TOKEN, metadata={"type": TOKEN})]
        self.api(rows)
        self.assertTrue(issues.poll("dev"))
        text = self.sender.call_args.args[1]
        for marker in ("Go · HTTP 503 · GET · error", "JS · TypeError", "событий в группе 123",
                       "событий в группе 12", "Закрыты в Sentry · 1", "/issues/3/", "UTC"):
            self.assertIn(marker, text)
        for secret in (TOKEN, "private", "other.invalid", "/api/", "token=", "/issues/4/"):
            self.assertNotIn(secret, text + self.state.read_text())
        self.api(rows)
        self.assertTrue(issues.poll("dev"))
        self.sender.assert_called_once()

    def test_browser_and_panic_labels_are_bounded(self):
        cases = {"Browser UnhandledRejection": "JS · UnhandledRejection",
                 "Browser TypeError private": "Ошибка", "Browser " + TOKEN: "Ошибка",
                 "Recovered panic POST /api/private": "Go · Recovered panic · POST",
                 "HTTP 503 EVIL /api/private": "Ошибка"}
        for raw, category in cases.items():
            self.assertEqual(issues.details(dict(title=raw)), {"category": category})


if __name__ == "__main__":
    unittest.main()
