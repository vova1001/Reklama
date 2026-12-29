import io
import json
import ssl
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


class ProbeTest(unittest.TestCase):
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
        with redirect_stdout(io.StringIO()):
            fetch.side_effect = ["connection failed", None, None, None, None, None]
            self.assertEqual(check.run("dev"), 0)
            self.assertEqual(fetch.call_count, 6)
            sleep.assert_called_once_with(3)
            fetch.reset_mock()
            fetch.side_effect = None
            fetch.return_value = "HTTP 503"
            self.assertEqual(check.run("prod", True), 1)
            self.assertEqual(fetch.call_count, 15)
            hosts = {call.args[0][0] for call in fetch.call_args_list}
            self.assertEqual(hosts, {"dealdo.site", "grafana.dealdo.site"})


class NotificationTest(unittest.TestCase):
    @patch("notify.http.client.HTTPSConnection")
    @patch.dict("os.environ", {}, clear=True)
    def test_no_incomplete_or_invalid_credentials(self, client):
        self.assertFalse(notify.send("dev", "down"))
        with patch.dict("os.environ", TELEGRAM_BOT_TOKEN="1:abc/other", TELEGRAM_CHAT_ID="1"):
            self.assertFalse(notify.send("dev", "down"))
        client.assert_not_called()

    @patch("notify.http.client.HTTPSConnection")
    @patch.dict("os.environ", TELEGRAM_BOT_TOKEN="1000:dummy_value", TELEGRAM_CHAT_ID="-42")
    def test_delivery_is_mocked_and_no_redirects(self, client):
        conn = client.return_value
        conn.getresponse.return_value = reply(307)
        self.assertFalse(notify.send("dev", "down"))
        self.assertEqual(conn.request.call_count, 1)
        conn.getresponse.return_value = reply(200, b'{"ok":false}')
        self.assertFalse(notify.send("prod", "recovered"))
        conn.getresponse.return_value = reply(200, b'{"ok":true}')
        self.assertTrue(notify.send("prod", "recovered"))
        self.assertEqual(client.call_args.args[0], "api.telegram.org")
        self.assertNotIn(b"dummy_value", conn.request.call_args.args[2])
        conn.getresponse.side_effect = TimeoutError("do not log credentials")
        with redirect_stdout(io.StringIO()) as output:
            self.assertFalse(notify.send("dev", "down"))
        self.assertEqual(output.getvalue(), "")


if __name__ == "__main__":
    unittest.main()
