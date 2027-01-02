import io
import json
import ssl
import shutil
import subprocess
import tempfile
import textwrap
from pathlib import Path
import unittest
from contextlib import redirect_stdout
from unittest.mock import Mock, patch

import check
import notify


def reply(status, body=b"", content_type="application/json"):
    response = Mock(status=status, length=None)
    response.getheader.return_value = content_type
    response.read.return_value = body
    return response


def receipt(topic, chat=-42):
    msg = {"chat": {"id": chat}, "message_id": 25, "message_thread_id": topic}
    return reply(200, json.dumps({"ok": True, "result": msg}).encode())


class ProbeTest(unittest.TestCase):
    def test_api_contracts(self):
        for path, data in [("/api/home", dict(categories=[], faq=[], creatorPlans=[], businessPlans=[])),
                           ("/api/auth/config", dict(google=False, email=True, csrfToken="secret"))]:
            self.assertIsNone(check.validate(reply(200, json.dumps(data).encode()), path))
            self.assertTrue(check.validate(reply(200, b'{}'), path))
            self.assertTrue(check.validate(reply(503), path))

    @patch("check.time.sleep")
    @patch("check.fetch", side_effect=lambda pair: "connection failed" if pair[1] == "/api/home" else None)
    def test_partial_outage_exports_only_paths(self, fetch, sleep):
        with tempfile.TemporaryDirectory() as work, redirect_stdout(io.StringIO()):
            target = Path(work) / "output"
            with patch.dict("os.environ", GITHUB_OUTPUT=str(target)):
                self.assertEqual(check.run("dev"), 1)
            self.assertEqual(target.read_text(), "failed_paths=/api/home\n")

    def test_page_guards(self):
        for path, marker in check.HTML.items():
            body = b"<html><h1 " + marker + b"></h1></html>"
            self.assertIsNone(check.validate(reply(200, body, "text/html; charset=utf-8"), path))
            self.assertTrue(check.validate(reply(200, b"<html>parked</html>", "text/html"), path))
            self.assertTrue(check.validate(reply(200, body, "text/plain"), path))
            self.assertTrue(check.validate(reply(200, body * 100000, "text/html"), path))

    def test_health_status(self):
        for path, key in [("/healthz", "status"), ("/api/health", "database")]:
            self.assertIsNone(check.validate(reply(200, json.dumps({key: "ok"}).encode()), path))
            self.assertTrue(check.validate(reply(503, b'{"status":"ok"}'), path))
            self.assertTrue(check.validate(reply(200, b'{"status":"bad"}'), path))
        self.assertIsNone(check.validate(reply(401), "/api/user"))
        self.assertTrue(check.validate(reply(200), "/api/user"))

    @patch("check.http.client.HTTPSConnection")
    def test_strict_tls_and_no_redirects(self, client):
        conn = client.return_value
        conn.getresponse.return_value = reply(302)
        self.assertIn("302", check.fetch(("dev.dealdo.site", "/")))
        self.assertEqual(conn.request.call_count, 1)
        context = client.call_args.kwargs["context"]
        self.assertTrue(context.check_hostname)
        self.assertEqual(context.verify_mode, ssl.CERT_REQUIRED)
        conn.getresponse.side_effect = ssl.SSLError("test")
        self.assertIn("TLS", check.fetch(("dev.dealdo.site", "/")))
        conn.getresponse.side_effect = None
        conn.getresponse.return_value = reply(200, b"not-json")
        self.assertTrue(check.fetch(("dev.dealdo.site", "/healthz")))

    @patch("check.time.sleep")
    @patch("check.fetch")
    def test_retry_healthy_round_and_no_premature_success(self, fetch, sleep):
        with redirect_stdout(io.StringIO()), patch.dict("os.environ", GITHUB_OUTPUT=""):
            fetch.side_effect = ["connection failed"] + [None] * 9
            self.assertEqual(check.run("dev"), 0)
            self.assertEqual(fetch.call_count, 10)
            sleep.assert_called_once_with(3)
            fetch.reset_mock()
            fetch.side_effect = None
            fetch.return_value = "HTTP 503"
            self.assertEqual(check.run("prod", True), 1)
            self.assertEqual(fetch.call_count, 21)
            hosts = {call.args[0][0] for call in fetch.call_args_list}
            self.assertEqual(hosts, {"dealdo.site", "grafana.dealdo.site"})

    @patch("check.fetch", return_value=None)
    def test_independent_grafana_probe_and_combined_local_check(self, fetch):
        with redirect_stdout(io.StringIO()):
            self.assertEqual(check.run("grafana"), 0)
            self.assertEqual({call.args[0] for call in fetch.call_args_list},
                             {(check.GRAFANA, "/api/health"), (check.GRAFANA, "/api/user")})
            fetch.reset_mock()
            self.assertEqual(check.run("dev", True), 0)
            self.assertEqual(fetch.call_count, 7)


class NotificationTest(unittest.TestCase):
    @patch.dict("os.environ", {"FAILED_PATHS": "/api/home,/api/auth/config,secret,/api/user"}, clear=True)
    def test_safe_deep_links_and_failed_probes(self):
        for env in ("dev", "prod"):
            for state in ("down", "recovered", "deployment"):
                text = notify.message(env, state)["text"]
                self.assertIn(f"/d/dealdo-dev?var-env={env}&from=now-1h&to=now", text)
                self.assertNotIn("secret", text)
                self.assertNotIn("/api/user", text)
                self.assertEqual("/api/home" in text, state == "down")
                self.assertEqual("/d/dealdo-http?" in text, state == "down")
        self.assertIn("/api/user", notify.message("grafana", "down")["text"])

    @patch("notify.http.client.HTTPSConnection")
    @patch.dict("os.environ", {"TELEGRAM_BOT_TOKEN": "1000:dummy_value", "TELEGRAM_CHAT_ID": "-42"},
                clear=True)
    def test_missing_topic_and_wrong_telegram_receipt(self, client):
        self.assertFalse(notify.send("dev", "down"))
        client.assert_not_called()
        with patch.dict("os.environ", TG_TOPIC_DEV="9"):
            for res in (receipt(8), receipt(9, -666), reply(200, b'{"ok":true}')):
                client.return_value.getresponse.return_value = res
                self.assertFalse(notify.send("dev", "down"))

    @patch.dict("os.environ", {"TG_TOPIC_DEPLOY": "7", "TG_TOPIC_CRITICAL": "8", "TG_TOPIC_DEV": "9"},
                clear=True)
    def test_topic_routing(self):
        for state in ("down", "recovered"):
            for env, topic in [("dev", 9), ("prod", 8), ("grafana", 9)]:
                self.assertEqual(notify.message(env, state)["message_thread_id"], topic)
        for env in ("dev", "prod"):
            self.assertEqual(notify.message(env, "deployment")["message_thread_id"], 7)
        test = notify.message("dev", "test")
        self.assertEqual(test["message_thread_id"], 9)
        self.assertIn("тест уведомлений", test["text"])
        self.assertNotIn("восстановлена", test["text"])
        self.assertIsNone(notify.message("prod", "test"))
        self.assertIsNone(notify.message("grafana", "test"))
        self.assertIsNone(notify.message("grafana", "deployment"))
        self.assertIsNone(notify.message("dev", "arbitrary text"))
        with patch.dict("os.environ", TG_TOPIC_CRITICAL=""):
            self.assertNotIn("message_thread_id", notify.message("prod", "down"))

    @patch("notify.http.client.HTTPSConnection")
    @patch.dict("os.environ", {"TELEGRAM_BOT_TOKEN": "1000:dummy_value", "TELEGRAM_CHAT_ID": "-42"},
                clear=True)
    def test_invalid_topic_does_not_fall_back_to_general(self, client):
        for topic in ("0", "01", "-1", "x", "2\n3", "2147483648", "9" * 10000):
            with patch.dict("os.environ", TG_TOPIC_DEV=topic):
                self.assertFalse(notify.send("dev", "down"))
        client.assert_not_called()

    @patch.dict("os.environ", {}, clear=True)
    def test_deployment_results(self):
        for statuses, expected in [
            (dict(RELEASE_RESULT="success", RELEASE_CODE="0"), "выкладка завершена"),
            (dict(CHECKS_RESULT="failure", RELEASE_RESULT="skipped"), "проверки CI"),
            (dict(PUBLISH_RESULT="failure", RELEASE_RESULT="skipped"), "публикации образов"),
            (dict(RELEASE_RESULT="failure", RELEASE_CODE="42"), "образы восстановлены"),
            (dict(RELEASE_RESULT="failure", RELEASE_CODE="43"), "откат не прошёл"),
            (dict(RELEASE_RESULT="failure", RELEASE_CODE="0"), "после установки"),
            (dict(RELEASE_RESULT="failure", RELEASE_CODE="1"), "ошибка выкладки."),
            (dict(RELEASE_RESULT="failure", RELEASE_CODE="255"), "ошибка выкладки."),
            (dict(RELEASE_RESULT="failure"), "ошибка выкладки."),
        ]:
            with self.subTest(statuses=statuses), patch.dict("os.environ", statuses):
                self.assertIn(expected, notify.message("dev", "deployment")["text"])

    @patch("notify.http.client.HTTPSConnection")
    @patch.dict("os.environ", {
        "TELEGRAM_BOT_TOKEN": "1000:dummy_value", "TELEGRAM_CHAT_ID": "-42", "TG_TOPIC_DEPLOY": "154",
        "GITHUB_REPOSITORY": "example/project", "GITHUB_SHA": "ab" * 20, "GITHUB_RUN_ID": "555",
        "GITHUB_ACTOR": "private", "GITHUB_EVENT_PATH": "private", "RELEASE_CODE": "private",
        "RELEASE_RESULT": "failure",
    }, clear=True)
    def test_only_safe_identifiers_in_deployment(self, client):
        conn = client.return_value
        conn.getresponse.return_value = receipt(154)
        self.assertTrue(notify.send("prod", "deployment"))
        payload = json.loads(conn.request.call_args.args[2])
        self.assertEqual(payload["message_thread_id"], 154)
        self.assertTrue(payload["link_preview_options"]["is_disabled"])
        self.assertIn("DealDo PROD", payload["text"])
        self.assertIn("abababababab", payload["text"])
        self.assertIn("https://github.com/example/project/actions/runs/555", payload["text"])
        self.assertNotIn("private", payload["text"])
        self.assertNotIn("dummy_value", payload["text"])
        with patch.dict("os.environ", GITHUB_REPOSITORY="private?token", GITHUB_SHA="private\n"):
            self.assertNotIn("private", notify.message("dev", "deployment")["text"])

    @patch("notify.http.client.HTTPSConnection")
    @patch.dict("os.environ", {}, clear=True)
    def test_no_incomplete_or_invalid_credentials(self, client):
        self.assertFalse(notify.send("dev", "down"))
        with patch.dict("os.environ", TELEGRAM_BOT_TOKEN="1:abc/other", TELEGRAM_CHAT_ID="1"):
            self.assertFalse(notify.send("dev", "down"))
        client.assert_not_called()

    @patch("notify.http.client.HTTPSConnection")
    @patch.dict("os.environ", {"TELEGRAM_BOT_TOKEN": "1000:dummy_value", "TELEGRAM_CHAT_ID": "-42",
                               "TG_TOPIC_CRITICAL": "8", "TG_TOPIC_DEV": "9"}, clear=True)
    def test_delivery_is_mocked_and_no_redirects(self, client):
        conn = client.return_value
        conn.getresponse.return_value = reply(307)
        self.assertFalse(notify.send("dev", "down"))
        self.assertEqual(conn.request.call_count, 1)
        conn.getresponse.return_value = reply(200, b'{"ok":false}')
        self.assertFalse(notify.send("prod", "recovered"))
        conn.getresponse.return_value = receipt(8)
        self.assertTrue(notify.send("prod", "recovered"))
        self.assertEqual(client.call_args.args[0], "api.telegram.org")
        self.assertNotIn(b"dummy_value", conn.request.call_args.args[2])
        conn.getresponse.side_effect = TimeoutError("do not log credentials")
        with redirect_stdout(io.StringIO()) as output:
            self.assertFalse(notify.send("dev", "down"))
        self.assertEqual(output.getvalue(), "")


WORKFLOW = Path(__file__).resolve().parents[3] / ".github/workflows/availability.yml"


@unittest.skipUnless(WORKFLOW.is_file() and shutil.which("jq"), "requires a full checkout and jq")
class WorkflowTest(unittest.TestCase):
    def test_transition_and_retry(self):
        # Execute the shell used on GitHub with local job data and no credentials.
        body = WORKFLOW.read_text().split("id: transition", 1)[1]
        script = textwrap.dedent(body.split("run: |\n", 1)[1].split("      - name:", 1)[0])
        stub = """
gh() {
  if [[ $2 == --method ]]; then echo 123; return; fi
  jq -r "$4" <<< "$JOBS"
}
"""
        for last, delivery, result, state in (
            ("success", "skipped", "failure", "down"),
            ("failure", "success", "failure", ""),
            ("failure", "skipped", "failure", ""),
            ("failure", "failure", "failure", "down"),
            ("failure", "success", "success", "recovered"),
            ("success", "failure", "success", "recovered"),
            ("success", "success", "success", ""),
        ):
            steps = [dict(name="HTTPS and page checks", conclusion=last),
                     dict(name="Telegram delivery", conclusion=delivery)]
            jobs = [dict(name="probe-prod", steps=[]), dict(name="probe-dev", steps=steps)]
            with self.subTest(last=last, delivery=delivery, result=result), tempfile.TemporaryDirectory() as work:
                out = Path(work) / "output"
                out.touch()
                subprocess.run(["bash", "-c", stub + script], check=True, timeout=5,
                               env=dict(GITHUB_REPOSITORY="test/test", GITHUB_OUTPUT=str(out), STAGE="dev",
                                        RESULT=result, JOBS=json.dumps(dict(jobs=jobs))))
                self.assertEqual(out.read_text().strip(), f"state={state}" if state else "")


if __name__ == "__main__":
    unittest.main()
