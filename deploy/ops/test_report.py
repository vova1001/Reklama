import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlparse

import report
import telegram_send

NOW = 1767247200  # 2026-01-01 09:00 MSK


class TestNotificationLinks(unittest.TestCase):
    def test_dashboard_links_match_provisioned_panels(self):
        root = Path(__file__).parent / "dashboards"
        for section in ("overview", "api", "security", "backup", "sentry"):
            path = root / ("api.json" if section == "api" else "dealdo.json")
            dashboard = json.loads(path.read_text())
            url = urlparse(telegram_send.grafana("prod", section))
            self.assertEqual((url.scheme, url.netloc, url.path),
                             ("https", "grafana.dealdo.site", "/d/" + dashboard["uid"]))
            query = parse_qs(url.query)
            self.assertEqual(query["var-env"], ["prod"])
            self.assertEqual(query["to"], ["now"])
            for panel in query.get("viewPanel", []):
                self.assertIn(int(panel), [p["id"] for p in dashboard["panels"]])
        with self.assertRaises(ValueError):
            telegram_send.grafana("dev&private")

    def test_topic_acknowledgement_is_required(self):
        valid = dict(chat={"id": -123}, message_thread_id=8, message_id=100)
        with patch.object(telegram_send, "api") as api:
            for message in ({}, dict(valid, chat={"id": -124}), dict(valid, message_thread_id=7),
                            dict(valid, message_id=0), {"message_id": 100}):
                api.return_value = message
                with self.assertRaises(RuntimeError):
                    telegram_send.post("123456:example", -123, 8, "test")
            api.return_value = valid
            telegram_send.post("123456:example", -123, 8, "test")
            self.assertTrue(api.call_args.kwargs["disable_notification"])
            self.assertTrue(api.call_args.kwargs["link_preview_options"]["is_disabled"])


def vector(*pairs):
    rows = [{"metric": {"env": env, "untrusted": "private"} if env else {},
             "value": [NOW, str(value)]} for env, value in pairs]
    return json.dumps({"status": "success", "data": {"resultType": "vector", "result": rows}})


class TestReport(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.topics = root / "telegram.topics"
        self.sender = Mock()
        for context in (patch.multiple(report, ROOT=root, TOPICS=self.topics),
                        patch.dict("sys.modules", telegram_send=self.sender)):
            context.start()
            self.addCleanup(context.stop)

    def test_delivery_is_opt_in(self):
        with patch.object(report, "digest", return_value="summary") as render:
            self.assertEqual(report.main([]), 0)
            for value in ('{}', '{"alerts": 10}', '{"reports": true}', '{"reports": 0}',
                          '{"reports": -7}', '{"reports": "1"}', '["reports"]', '{'):
                self.topics.write_text(value)
                report.main([])
            render.assert_not_called()
            self.topics.write_text('{"reports": 3}')
            with patch("builtins.print") as output:
                self.assertEqual(report.main(["--preview"]), 0)
                output.assert_called_once_with("summary")
            self.sender.send.assert_not_called()
            self.sender.send.return_value = True
            self.assertEqual(report.main([]), 0)
            self.sender.send.assert_called_once_with("reports", "summary")
            self.sender.send.return_value = False
            self.assertEqual(report.main([]), 1)

    def test_both_environments(self):
        (report.ROOT / "prod").mkdir()
        (report.ROOT / "prod/current").touch()
        samples = {
            "availability": (99.91, 100), "minutes": (720, 1440),
            "requests": (100, 0), "errors": (3, 0), "p95": (45, "NaN"),
            "backup": (NOW - 3600, NOW - 92000), "timer": (1, 1), "failed": (0, 0),
        }
        host = {"cpu": 12, "memory": 54, "disk": 65}

        def fake_run(*args):
            if "psql" in args:
                self.assertIn("default_transaction_read_only=on", args[3])
                self.assertIn("statement_timeout=3000", args[3])
                self.assertIn(f"dealdo.report_end={NOW}", args[3])
                self.assertEqual(args[-1], report.COUNTS)
                return {"reklama-dev-db-1": "6|4", "reklama-prod-db-1": "8|5"}[args[4]]
            self.assertIn("prometheus", args)
            url = urlparse(args[-1])
            self.assertEqual(url.hostname, "127.0.0.1")
            params = parse_qs(url.query)
            self.assertEqual(params["time"], [str(NOW)])
            key = next(k for k, expr in report.QUERIES.items() if params["query"] == [expr])
            if key in host:
                return vector((None, host[key]))
            dev, prod = samples[key]
            return vector(("dev", dev), ("prod", prod))

        with patch.object(report, "run", side_effect=fake_run):
            text = report.digest(NOW)
        dev, prod = text.split("\nPROD\n")
        self.assertIn("01.01.2026 09:00 МСК", dev)
        self.assertIn("аккаунтов 6 · создано заданий 4", dev)
        self.assertIn("аккаунтов 8 · создано заданий 5", prod)
        self.assertIn("99.91% · покрытие 50.0%", dev)
        self.assertIn("5xx 3 (3.00%)", dev)
        self.assertIn("p95 45 мс", dev)
        self.assertIn("проверена 1.0 ч назад", dev)
        self.assertIn("устарела", prod)
        for env, section in (("dev", dev), ("prod", prod)):
            self.assertIn(f"/d/dealdo-dev?var-env={env}&from={(NOW-86400)*1000}&to={NOW*1000}", section)
        self.assertIn("p95 нет данных", prod)
        self.assertNotIn("5xx 0 (", prod)
        self.assertIn("CPU в среднем 12.0%", text)
        self.assertIn("RAM 54.0% · диск 65.0%", text)
        self.assertNotIn("private", text)
        self.assertLess(len(text), 4096)

    def test_outage_and_inactive_prod(self):
        with patch.object(report, "run", side_effect=subprocess.TimeoutExpired("private", 7)) as run:
            text = report.digest(NOW)
        self.assertNotIn("private", text)
        self.assertIn("нет данных", text)
        self.assertIn("PROD · не запущен", text)
        self.assertNotIn("var-env=prod", text)
        self.assertNotIn("reklama-prod-db-1", str(run.call_args_list))

    def test_invalid_data(self):
        with patch.object(report, "run", return_value="4|private"):
            self.assertEqual(report.business("dev", NOW), (report.UNKNOWN, report.UNKNOWN))
        with patch.object(report, "run", return_value=vector(("dev", "bad"), ("prod", 0), (None, "+Inf"))):
            self.assertEqual(report.query("expr", NOW), {"prod": 0})
        with patch.object(report, "run", return_value='{"status":"error","error":"private"}'):
            self.assertEqual(report.query("expr", NOW), {})

    def test_backup_states(self):
        self.assertIn("ошибка", report.backup_status({"backup": NOW, "failed": 1}, NOW))
        self.assertIn("выключен", report.backup_status({"backup": NOW, "timer": 0}, NOW))
        self.assertIn("нет проверенной копии", report.backup_status({"backup": 0}, NOW))
        self.assertEqual(report.backup_status({"backup": NOW + 100}, NOW), report.UNKNOWN)


if __name__ == "__main__":
    unittest.main()
