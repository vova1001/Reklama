"""No credentials, requests or real system services."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import drill


class DrillTest(unittest.TestCase):
    @patch("drill.am_read")
    def test_only_telegram_metrics(self, read):
        read.return_value = '''# TYPE alertmanager_notifications_total counter
alertmanager_notifications_total{integration="telegram"} 21
alertmanager_notifications_total{integration="email"} 99
alertmanager_notifications_failed_total{integration="telegram",reason="serverError"} 2
alertmanager_notifications_failed_total{integration="telegram",reason="clientError"} 5'''
        self.assertEqual(drill.notifications(), [21, 7])

    @patch("drill.wait_stage")
    @patch("drill.notifications", return_value=[5, 0])
    def test_no_production_series_even_on_error(self, counts, wait):
        with tempfile.TemporaryDirectory() as work, patch.object(drill, "DATA", Path(work)):
            directory = Path(work, "metrics")
            directory.mkdir()
            path = directory / "delivery-test.prom"
            def fail(*args):
                self.assertRegex(path.read_text(), r'^dealdo_delivery_probe\{env="dev",service="test-a"\} [0-9]+\n$')
                self.assertEqual(path.stat().st_mode & 0o777, 0o644)
                raise TimeoutError()
            wait.side_effect = fail
            with self.assertRaises(TimeoutError):
                drill.test_alert("a")
            self.assertEqual(list(directory.iterdir()), [])

    @patch("drill.time.sleep")
    @patch("drill.am_read")
    @patch("drill.notifications")
    def test_wrong_alert_and_delivery_failure(self, counts, read, sleep):
        alert = dict(labels=dict(alertname="DealDoDeliveryTest", service="test-a"),
                     status=dict(state="active"), receivers=[dict(name="dev")])
        read.side_effect = ["[]", json.dumps([alert]), "[]"]
        counts.return_value = [11, 0]
        self.assertEqual(drill.wait_stage("test-a", [10, 0], True), [11, 0])
        self.assertEqual(sleep.call_count, 1)
        counts.return_value = [12, 1]
        with self.assertRaises(ValueError):
            drill.wait_stage("test-a", [11, 0], False)

    @patch("drill.http.client.HTTPSConnection")
    def test_empty_dev_event_without_cookies(self, conn):
        c = conn.return_value
        response = c.getresponse.return_value
        response.status = 204
        response.getheader.return_value = "b"*32
        self.assertEqual(drill.js_probe(), "b"*32)
        conn.assert_called_once_with("dev.dealdo.site", timeout=10)
        c.request.assert_called_once_with("POST", "/api/telemetry/js-error", b"",
                                         headers={"Origin": "https://dev.dealdo.site",
                                                  "X-DealDo-Error": "URIError:999999:1"})
        response.getheader.return_value = "../"
        with self.assertRaises(ValueError):
            drill.js_probe()

    @patch("drill.sentry.get")
    @patch("drill.sentry.project", return_value="42")
    @patch("drill.sentry.load")
    def test_match_exact_event_only(self, load, project, get):
        event = "a"*32
        state = dict(at=120, issues={"12": dict(open=True, last=105, category="JS · URIError")})
        config = dict(org="dealdo-1g", project="42", token="example")
        load.side_effect = [dict(state, at=10), state, config, state, config]
        self.assertFalse(drill.observed(event, 100))
        get.assert_not_called()
        get.return_value = (dict(eventID="b"*32, groupID="12"), "")
        self.assertFalse(drill.observed(event, 100))
        get.return_value = (dict(eventID=event, groupID="12"), "")
        self.assertTrue(drill.observed(event, 100))
        get.assert_called_with("example", "organizations/dealdo-1g/issues/12/events/" + event + "/")

    @patch("drill.send", return_value=True)
    @patch("drill.report_file", return_value=True)
    @patch("drill.risk")
    def test_separate_delivery_paths(self, risk, report, send):
        risk.destination.return_value = ({}, "token")
        risk.private_json.return_value = {}
        for topic in drill.TOPICS:
            self.assertTrue(drill.topic_test(topic, "abc"))
        self.assertEqual([x.args[0] for x in send.call_args_list],
                         ["critical", "warning", "dev", "deploy", "sentry", "backup"])
        risk.query.assert_called_once_with("dev")
        risk.deliver.assert_called_once()
        report.assert_called_once_with("abc")
