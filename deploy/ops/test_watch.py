import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import watch


class WatchTests(unittest.TestCase):
    @patch("watch.subprocess.check_output")
    def test_stack_and_active_destination(self, run):
        expected = {"url": "http://alertmanager:9093/api/v2/alerts"}
        for entries in ([], [{"url": "https://private"}], [expected]):
            body = json.dumps({"status": "success", "data": {
                "activeAlertmanagers": entries, "droppedAlertmanagers": [expected]}})
            run.side_effect = [b"", b"", body]
            self.assertEqual(not watch.probe(), entries == [expected])
        calls = [c.args[0] for c in run.call_args_list[-3:]]
        self.assertEqual(calls[0][:5], ["docker", "compose", "exec", "-T", "prometheus"])
        self.assertEqual(calls[0][5:], ["promtool", "check", "ready", "--url=http://127.0.0.1:9090"])
        self.assertEqual(calls[1][5:], ["promtool", "check", "ready", "--url=http://alertmanager:9093"])
        self.assertEqual(calls[2][-1], "http://127.0.0.1:9090/api/v1/alertmanagers")

    @patch("watch.subprocess.check_output")
    def test_probe_errors_are_bounded(self, run):
        for outage in ([OSError("private")], [b"", subprocess.TimeoutExpired("private", 8)],
                       [b"", b"", b"private"], [b"", b"", b"{}"]):
            run.side_effect = outage
            reason = watch.probe()
            self.assertTrue(reason)
            self.assertNotIn("private", reason)

    def setUp(self):
        self.path = Path(self.enterContext(tempfile.TemporaryDirectory())) / "watch.json"
        self.send = self.enterContext(patch.object(watch, "send", return_value=True))

    def test_restart_and_gaps_are_quiet(self):
        for now in (0, 60, 120, 179, 500, 560):
            self.assertTrue(watch.tick("down", now, self.path))
        self.assertTrue(watch.tick("", 620, self.path))
        self.send.assert_not_called()
        self.assertFalse(self.path.exists())

    def test_one_notification_per_transition_and_retries(self):
        self.send.side_effect = [False, True, False, True]
        for now in (0, 60, 120):
            self.assertTrue(watch.tick("down", now, self.path))
        self.send.assert_not_called()
        self.assertFalse(watch.tick("down", 180, self.path))
        self.assertTrue(watch.tick("down", 360, self.path))
        self.assertTrue(watch.tick("down", 420, self.path))
        self.assertFalse(watch.tick("", 480, self.path))
        self.assertTrue(watch.tick("", 540, self.path))
        self.assertTrue(watch.tick("", 600, self.path))
        self.assertEqual(self.send.call_count, 4)
        for i, call in enumerate(self.send.call_args_list):
            self.assertEqual(call.args[0], "critical")
            self.assertIn("восстановлен" if i >= 2 else "down", call.args[1])
            self.assertIn("grafana.dealdo.site", call.args[1])
            self.assertEqual(call.kwargs.get("silent", True), i >= 2)
        self.assertFalse(self.path.exists())

    def test_recovery_before_delivery(self):
        self.send.side_effect = [False, True]
        for now in (0, 60, 120, 180):
            watch.tick("down", now, self.path)
        self.assertTrue(watch.tick("", 240, self.path))
        self.assertIn("восстановлен", self.send.call_args.args[1])
        self.assertFalse(self.path.exists())
