"""No database, Telegram credentials or network required."""
import json
from pathlib import Path
import tempfile
from unittest import TestCase
from unittest.mock import patch

import risk


class RiskTests(TestCase):
    def setUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        self.base = root / "ops"
        self.data = self.base / "data/risk"
        self.data.mkdir(parents=True)
        for mod in (risk, risk.forum_files):
            self.enterContext(patch.object(mod, "BASE", self.base))
        self.enterContext(patch.object(risk, "DATA", self.data))
        self.clock = self.enterContext(patch.object(risk.time, "time", return_value=10000))
        self.sql = self.enterContext(patch.object(risk.subprocess, "run"))
        self.sql.return_value.stdout = "admin_denied\t72\t5\n"
        self.api = self.enterContext(patch.object(risk, "api", return_value={
            "chat": {"id": -123}, "message_thread_id": 6}))
        self.room = self.enterContext(patch.object(risk.forum_files, "api", return_value={
            "id": -123, "title": "DealDo", "type": "supergroup", "is_forum": True}))
        for env in risk.ENVIRONMENTS:
            (root / env).mkdir()
            (root / env / "current").write_text("installed")
            folder = self.base / "data/activity" / env
            folder.mkdir(parents=True)
            risk.store(folder / "config.json", dict(telegram=True, forum=dict(
                topic="reports", recipient="age1"+"a"*58, env=env, thread_id=8, bot_id=123456, chat_id=-123)))
        for key, value in [("chat", "-123"), ("token", "123456:example")]:
            p = self.base / ("telegram." + key)
            p.write_text(value)
            p.chmod(0o600)
        self.topics = dict(critical=1, warning=2, dev=3, deploy=4, sentry=5, security=6, backup=7, reports=8)
        risk.store(self.base / "telegram.topics", self.topics)

    def test_isolation_cooldown_and_no_id_in_probe(self):
        for env in risk.ENVIRONMENTS:
            risk.review(env, connect=True)
            self.assertNotIn("72", self.api.call_args.kwargs["text"])
            self.assertTrue(self.api.call_args.kwargs["disable_notification"])
            risk.review(env)
            self.assertEqual(self.api.call_args.kwargs["message_thread_id"], 6)
            self.assertIn("ID 72", self.api.call_args.kwargs["text"])
            self.assertIn(env.upper(), self.api.call_args.kwargs["text"])
            host = "dev.dealdo.site" if env == "dev" else "dealdo.site"
            self.assertIn(f"https://{host}/admin\n", self.api.call_args.kwargs["text"])
            self.assertIn(f"/d/dealdo-dev?var-env={env}&", self.api.call_args.kwargs["text"])
            self.assertFalse(self.api.call_args.kwargs["disable_notification"])
            self.assertIn(f"reklama-{env}-db-1", self.sql.call_args.args[0])
            self.assertIn("BEGIN READ ONLY", self.sql.call_args.kwargs["input"])
            self.assertNotIn("example", (self.data / f"{env}.json").read_text())
            risk.review(env)
        self.assertEqual(self.api.call_count, 4)
        self.clock.return_value += risk.COOLDOWN
        risk.review("dev")
        self.assertEqual(self.api.call_count, 5)
        self.sql.return_value.stdout = ""
        self.clock.return_value += risk.COOLDOWN
        risk.review("dev")
        self.assertEqual(json.loads((self.data / "dev.json").read_text()), {})

    def test_no_delivery_to_public_or_changed_recipient(self):
        risk.review("dev", connect=True)
        self.api.reset_mock()
        self.room.return_value["username"] = "public"
        with self.assertRaises(ValueError):
            risk.review("dev")
        del self.room.return_value["username"]
        risk.store(self.base / "telegram.topics", dict(self.topics, security=55))
        for connect in (False, True):
            with self.assertRaises(ValueError):
                risk.review("dev", connect)
        self.api.assert_not_called()

    def test_invalid_data_or_disabled_environment(self):
        for row in ("x\t42\t5", "reported\t0\t5", "reported\t2\ttext", "reported\t2\t4\turl"):
            self.sql.return_value.stdout = row
            with self.assertRaises(ValueError):
                risk.review("dev", True)
        (self.base.parent / "prod/current").unlink()
        with self.assertRaises(ValueError):
            risk.review("prod", True)
        self.api.assert_not_called()

    def test_failed_delivery_does_not_acknowledge(self):
        risk.review("dev", True)
        self.api.return_value["message_thread_id"] = 3
        with self.assertRaises(ValueError):
            risk.review("dev")
        self.assertFalse((self.data / "dev.json").exists())
        self.api.return_value["message_thread_id"] = 6
        risk.review("dev")
        self.assertIn("ID 72", self.api.call_args.kwargs["text"])

    def test_large_batch_and_allowlist(self):
        sql = risk.SQL.read_text()
        for code in risk.RULES:
            self.assertIn("'" + code + "'", sql)
        self.sql.return_value.stdout = "".join(f"views_spike\t{i}\t10000\n" for i in range(1, 25))
        risk.review("dev", True)
        risk.review("dev")
        self.assertEqual(self.api.call_args.kwargs["text"].count("ID "), 20)
        risk.review("dev")
        self.assertEqual(self.api.call_args.kwargs["text"].count("ID "), 4)
