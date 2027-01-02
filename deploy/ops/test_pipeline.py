"""Loopback-only smoke test. Run with prometheus and alertmanager on PATH."""
import json
import os
import shutil
import socket
import subprocess
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

from telegram_config import config
from telegram_send import TOPICS


def address():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return f"127.0.0.1:{sock.getsockname()[1]}"


CHAT = "-10012345"
IDS = dict(zip(TOPICS, range(1, 9)))
CASES = dict(dev="Route5xx", critical="Route5xxBurst", warning="MonitoringTargetDown",
             backup="BackupJobFailed", sentry="SentryPollStale", security="RiskMonitorStale")


class Fixture(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path != "/metrics":
            return self.send_error(404)
        fail = int(not self.server.healthy.is_set())
        now = int(time.time())
        last_success = 0 if fail else now
        metrics = f"""dealdo_sample_seconds{{env="dev"}} {now}
dealdo_route_5xx_5m{{env="dev",method="GET",route="/api/tasks/{{id}}"}} {fail}
dealdo_route_5xx_5m{{env="prod",method="GET",route="/api/tasks/{{id}}"}} {3*fail}
node_textfile_scrape_error {fail}
dealdo_backup_failed{{env="dev"}} {fail}
dealdo_monitor_last_success_seconds{{env="dev",service="risk"}} {last_success}
dealdo_monitor_last_success_seconds{{env="dev",service="sentry-issues"}} {last_success}
"""
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; version=0.0.4")
        self.end_headers()
        self.wfile.write(metrics.encode())

    def do_POST(self):
        if self.path != "/bot123456:example/sendMessage":
            return self.send_error(404)
        request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.server.messages.append(request)
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        result = {"message_id": len(self.server.messages), "date": int(time.time()),
                  "chat": {"type": "supergroup", "id": int(request["chat_id"])},
                  "message_thread_id": int(request["message_thread_id"]),
                  "from": {"id": 123456, "is_bot": True, "first_name": "Mock"}}
        self.wfile.write(json.dumps({"ok": True, "result": result}).encode())


@unittest.skipUnless(shutil.which("prometheus") and shutil.which("alertmanager"),
                     "requires prometheus and alertmanager on PATH")
class Pipeline(unittest.TestCase):
    def test_delivery_and_recovery(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        fixture = self.enterContext(ThreadingHTTPServer(("127.0.0.1", 0), Fixture))
        fixture.healthy = threading.Event()
        fixture.messages = []
        threading.Thread(target=fixture.serve_forever, daemon=True).start()
        self.addCleanup(fixture.shutdown)
        target = f"127.0.0.1:{fixture.server_port}"
        am = address()
        # Use the deployed rules verbatim, including one-minute hold periods.
        # Shorten only notification batching, scrape and evaluation intervals.
        (root / "rules.yml").write_bytes(Path(__file__).with_name("rules.yml").read_bytes())
        (root / "token").write_text("123456:example")
        cfg = config(CHAT, IDS).replace("group_interval: 5m", "group_interval: 2s")
        cfg = cfg.replace("group_wait: 20s", "group_wait: 2s").replace("group_wait: 10s", "group_wait: 2s")
        cfg = cfg.replace("/etc/alertmanager/token", f"token\n        api_url: http://{target}")
        self.assertEqual(cfg.count("telegram_configs:"), 6)
        self.assertEqual(cfg.count(f"api_url: http://{target}"), 6)
        (root / "am.yml").write_text(cfg)
        (root / "prom.yml").write_text(f"""
global: {{scrape_interval: 1s, evaluation_interval: 1s}}
rule_files: ["rules.yml"]
alerting:
  alertmanagers:
    - static_configs:
        - targets: ["{am}"]
scrape_configs:
  - job_name: shared
    static_configs:
      - targets: ["{target}"]
""")
        processes = []
        log = self.enterContext((root / "test.log").open("w+"))

        def launch(binary, addr, *args):
            proc = subprocess.Popen([str(Path(shutil.which(binary)).resolve()), f"--web.listen-address={addr}", *args],
                                    cwd=root, env={"HOME": str(root), "PATH": os.defpath},
                                    stdout=log, stderr=subprocess.STDOUT)
            self.addCleanup(proc.wait, timeout=8)
            self.addCleanup(proc.terminate)
            processes.append(proc)

        launch("alertmanager", am, "--cluster.listen-address=", "--config.file=am.yml")
        launch("prometheus", address(), "--config.file=prom.yml", "--rules.alert.resend-delay=3s")

        for recovery, timeout in [(False, 95), (True, 25)]:
            if recovery:
                fixture.healthy.set()
            deadline = time.monotonic() + timeout
            while len(fixture.messages) < len(CASES) * (1 + recovery):
                if time.monotonic() > deadline or any(p.poll() is not None for p in processes):
                    self.fail(f"Received {len(fixture.messages)} messages. " + (root / "test.log").read_text()[-2200:])
                time.sleep(0.25)

        self.assertEqual(len(fixture.messages), 2 * len(CASES))
        for topic, name in CASES.items():
            batch = [m for m in fixture.messages if int(m["message_thread_id"]) == IDS[topic]]
            self.assertEqual(len(batch), 2, topic)
            for i, msg in enumerate(batch):
                self.assertEqual(str(msg["chat_id"]), CHAT)
                text = unquote(msg["text"])
                self.assertEqual("✅ Снято" in text, bool(i))
                self.assertIn(name, text)
                self.assertIn("https://grafana.dealdo.site/d/dealdo-dev?", text)
                if topic in ("dev", "critical"):
                    self.assertIn("var-env=" + ("dev" if topic == "dev" else "prod"), text)
                    self.assertIn("var-method=GET&amp;var-route=/api/tasks/{id}", text)
                    self.assertIn("viewPanel=15", text)
                if topic == "warning":
                    self.assertIn("· VPS", text)


if __name__ == "__main__":
    unittest.main()
