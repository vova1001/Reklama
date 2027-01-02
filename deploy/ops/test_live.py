import copy
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import live
from live import event, render_http

ROW = dict(method="GET", route="/api/tasks/{id}", counts={"200": 9, "503": 1},
           buckets={bound: 0 if bound == "0.005" else 10 for bound in live.BOUNDS}, sum=0.1)


class TestLive(unittest.TestCase):
    def test_new_route_failure_expires_and_counts_once(self):
        error = dict(method="GET", route="/api/tasks/{id}", status=503, support_id="private")
        metric = 'dealdo_route_5xx_5m{env="dev",method="GET",route="/api/tasks/{id}"} '
        with tempfile.TemporaryDirectory() as tmp, patch.object(live, "DATA", Path(tmp)):
            self.assertEqual(live.recent_errors("dev", [error, dict(error, status=404)], 1000), [metric+"1"])
            self.assertEqual(live.recent_errors("prod", [], 1015), [])
            self.assertEqual(live.recent_errors("dev", [error, error], 1030), [metric+"3"])
            self.assertEqual(live.recent_errors("dev", [], 1300), [metric+"2"])
            path = Path(tmp, "route-errors-dev.json")
            self.assertNotIn("private", path.read_text())
            self.assertEqual(live.recent_errors("dev", [], 1330), [])
            path.write_text('[[1320, "GET", "/api/tasks?secret", 1]]')
            self.assertEqual(live.recent_errors("dev", [error], 1345), [metric+"1"])

    def test_labels(self):
        for env in ["dev", "prod"]:
            result = render_http([ROW], env)
            self.assertIn(f'dealdo_backend_5xx_total{{env="{env}"}} 1', result)
            self.assertIn(f'dealdo_http_requests_total{{env="{env}",method="GET",route="/api/tasks/{{id}}",status="503"}} 1', result)
            self.assertIn(f'dealdo_http_duration_seconds_count{{env="{env}",method="GET",route="/api/tasks/{{id}}"}} 10', result)
        self.assertIn('dealdo_backend_5xx_total{env="dev"} 0', render_http([], "dev"))
        browser = dict(ROW, method="POST", route="/api/telemetry/js-error", counts={"204":10})
        self.assertIn('dealdo_browser_reports_total{env="prod"} 10', render_http([browser], "prod"))

    def test_delivery_warning_is_sanitized(self):
        raw = json.dumps(dict(msg="Sentry delivery failed", detail="secret"))
        self.assertEqual(event(raw,"backend"), dict(service="sentry", event="delivery_failed"))

    def test_activity_failures_are_counted_without_identifiers(self):
        raw = json.dumps(dict(msg="Activity record failed", level="WARN", user_id=42,
                              request_id="private", support_id="a"*32, detail="secret"))
        safe = dict(service="activity", event="record_failed")
        self.assertEqual(event(raw, "backend"), safe)
        self.assertNotEqual(event(raw, "frontend"), safe)
        with tempfile.TemporaryDirectory() as tmp, patch.object(live, "DATA", Path(tmp)), \
                patch.object(live, "services", return_value={"backend": "test"}), \
                patch.object(live, "run", return_value="[]"), patch.object(live, "collect"), \
                patch.object(live.subprocess, "Popen") as popen:
            Path(tmp, "events").mkdir()
            proc = popen.return_value.__enter__.return_value
            proc.returncode = 0
            for env, lines in [("dev", [raw, raw]), ("prod", [])]:
                proc.stdout = lines
                self.assertIn(f'dealdo_activity_record_failures{{env="{env}"}} {float(len(lines))}', live.live(env))
                rows = Path(tmp, "events", env + ".log").read_text().splitlines()
                for line in rows[:-1]:
                    item = json.loads(line)
                    item.pop("sample")
                    self.assertEqual(item, safe)

    def test_sentry_success_is_safe_and_distinct_from_failures(self):
        raw = dict(msg="Sentry accepted", component="go", detail="secret", support_id="a"*32)
        self.assertEqual(event(json.dumps(raw), "backend"),
                         dict(service="sentry", event="accepted", component="go"))
        self.assertIsNone(event(json.dumps(dict(raw, component="arbitrary")), "backend"))

    def test_bad_rows(self):
        bad = copy.deepcopy(ROW)
        bad["buckets"]["0.1"] = 1
        for rows in [[bad], [ROW, ROW], [dict(ROW, route='/api/tasks?token=secret')],
                     [dict(ROW, method='GET"')], [dict(ROW, counts={'200': 4})]]:
            with self.assertRaises(ValueError):
                render_http(rows, "dev")

    def test_sanitized_event(self):
        record = dict(msg="http", path="/api/tasks/personal?key=secret", method="GET",
                      route=ROW["route"], ms=90, status=503, support_id="a"*32, request_id="private")
        self.assertEqual(event(json.dumps(record), "backend"),
                         dict(service="backend", method="GET", route=ROW["route"], status=503, ms=90, support_id="a"*32))
        self.assertNotIn("support_id", event(json.dumps(dict(record, support_id="spoof")), "backend"))
        self.assertIsNone(event(json.dumps(dict(record, route=record["path"])), "backend"))
        self.assertIsNone(event('{"msg":"OTP 1234","email":"a@b.c"}', "backend"))
        self.assertNotIn("secret", str(event('{"level":"ERROR","err":"secret"}','backend')))

    def test_metrics_independent_of_logs(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(live, "DATA", Path(tmp)), \
                patch.object(live, "run", return_value=json.dumps([ROW])), \
                patch.object(live, "read_events", side_effect=TimeoutError()):
            Path(tmp, "events").mkdir()
            metrics = live.live("dev")
            self.assertIn('dealdo_live_up{env="dev",service="backend-logs"} 0.0', metrics)
            self.assertIn('dealdo_backend_5xx_total{env="dev"} 1', metrics)


if __name__ == "__main__":
    unittest.main()
