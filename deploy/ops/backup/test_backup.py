import json
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

import backup


class BackupChecks(unittest.TestCase):
    def test_missing_and_truncated_objects(self):
        manifest = backup.media_manifest("a"*22+"|page_video|10\n"+"b"*22+"|task_photo|6")
        sizes = {k: (10 if k.endswith("/video") else 2) for _, keys in manifest.values() for k in keys}
        backup.validate_sizes(manifest, sizes)
        key = next(iter(sizes))
        sizes[key] -= 1
        with self.assertRaises(RuntimeError):
            backup.validate_sizes(manifest, sizes)
        del sizes[key]
        with self.assertRaises(RuntimeError):
            backup.validate_sizes(manifest, sizes)

    def test_paths(self):
        with self.assertRaises(RuntimeError):
            backup.media_manifest("../../outside|page_video|3")

    def test_remote(self):
        settings = dict(host="store.example.org", key="fake", secret="test", password="x"*32,
                        region="us-east-1", bucket="private")
        with patch("socket.getaddrinfo", return_value=[(0,0,0,"",("127.0.0.1",443))]):
            with self.assertRaises(RuntimeError):
                backup.repository("dev", settings)
        with patch("socket.getaddrinfo", return_value=[(0,0,0,"",("93.184.216.34",443))]):
            self.assertNotEqual(backup.repository("dev", settings)["RESTIC_REPOSITORY"],
                                backup.repository("prod", settings)["RESTIC_REPOSITORY"])
            with self.assertRaises(RuntimeError):
                backup.repository("dev", dict(settings, bucket="../dev"))

    def test_corrupted_readback(self):
        with tempfile.TemporaryDirectory() as work:
            stage = Path(work) / "snapshot"
            stage.mkdir()
            (stage / "database.dump").write_bytes(b"test")
            restored = Path(work) / "restored"
            restored.mkdir()
            (restored / "database.dump").write_bytes(b"oops")
            with patch.object(backup, "run", return_value='{"snapshot_id":"00000000"}'):
                with self.assertRaises(RuntimeError):
                    backup.upload("dev", {}, stage)


class LocalBackupChecks(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        root = Path(work.name).resolve()
        data = root / "ops/data"
        config = data / "backup-config"
        config.mkdir(parents=True, mode=0o700)
        data.chmod(0o700)
        locations = patch.multiple(backup, ROOT=root, DATA=data, CONFIG=config)
        locations.start()
        self.addCleanup(locations.stop)
        self.path = config / "dev.json"
        self.repo = backup.local_path("dev")
        self.remote = {"RESTIC_REPOSITORY": str(self.repo), "RESTIC_PASSWORD": "private"}
        self.ident = json.dumps({"id": "a" * 64})

    def test_isolated_idempotent_setup_and_identity_pin(self):
        with patch.object(backup, "run", return_value=self.ident) as run:
            dev = backup.open_repository("dev", self.path, "local")
            prod = backup.open_repository("prod", backup.CONFIG / "prod.json", "local")
            self.assertNotEqual(dev["RESTIC_REPOSITORY"], prod["RESTIC_REPOSITORY"])
            self.assertNotEqual(dev["RESTIC_PASSWORD"], prod["RESTIC_PASSWORD"])
            self.assertEqual(self.path.stat().st_mode & 0o777, 0o600)
            self.assertEqual(self.repo.stat().st_mode & 0o777, 0o700)
            self.assertEqual(backup.open_repository("dev", self.path, "local"), dev)
            self.assertEqual(sum("init" in call.args for call in run.call_args_list), 2)
            with self.assertRaises(RuntimeError):
                backup.open_repository("dev", self.path, "s3")
            run.return_value = json.dumps({"id": "b" * 64})
            with self.assertRaisesRegex(RuntimeError, "changed"):
                backup.open_repository("dev", self.path)
            self.path.chmod(0o644)
            with self.assertRaisesRegex(RuntimeError, "credential"):
                backup.open_repository("dev", self.path)

    def test_refuses_s3_switch_and_existing_directory(self):
        backup.write_private(self.path, '{"host":"example.org"}')
        with patch.object(backup, "run") as run:
            with self.assertRaisesRegex(RuntimeError, "change"):
                backup.open_repository("dev", self.path, "local")
            self.assertFalse(self.repo.exists())
            self.path.unlink()
            self.repo.parent.mkdir(mode=0o700)
            self.repo.mkdir(mode=0o700)
            with self.assertRaisesRegex(RuntimeError, "adopt"):
                backup.open_repository("dev", self.path, "local")
            run.assert_not_called()

    def test_no_follow_and_no_recreation(self):
        with patch.object(backup, "run", return_value=self.ident) as run:
            backup.open_repository("dev", self.path, "local")
            run.reset_mock()
            link = self.repo / "data"
            link.symlink_to(backup.CONFIG)
            with self.assertRaises(RuntimeError):
                backup.open_repository("dev", self.path)
            link.unlink()
            self.repo.rmdir()
            with self.assertRaises(FileNotFoundError):
                backup.open_repository("dev", self.path, "local")
            self.repo.symlink_to(backup.CONFIG)
            with self.assertRaises(RuntimeError):
                backup.open_repository("dev", self.path, "local")
            run.assert_not_called()

    def test_rotation_scoped_to_tag_and_only_after_verification(self):
        row = dict(id="b" * 64, tags=["dealdo-local-dev"])
        with patch.object(backup, "run", return_value=json.dumps([row])) as run, \
                patch.object(backup.shutil, "disk_usage", return_value=SimpleNamespace(free=2**40)):
            for remote in ({"RESTIC_REPOSITORY": "s3:example"}, {"RESTIC_REPOSITORY": str(backup.local_path("prod"))}):
                with self.assertRaises(RuntimeError):
                    backup.rotate_local("dev", remote, row["id"])
            run.assert_not_called()
            with self.assertRaises(RuntimeError):
                backup.rotate_local("dev", self.remote, "c" * 64)
            run.return_value = json.dumps([row, dict(id="c" * 64, tags=["other"])])
            with self.assertRaises(RuntimeError):
                backup.rotate_local("dev", self.remote, row["id"])
            self.assertTrue(all("snapshots" in call.args for call in run.call_args_list))
            run.reset_mock()
            run.return_value = json.dumps([row])
            backup.rotate_local("dev", self.remote, row["id"])
            commands = [call.args[2:] for call in run.call_args_list]
            self.assertEqual(commands[1], ("forget", "--tag", "dealdo-local-dev", "--group-by", "tags",
                                           "--keep-daily", "7"))
            self.assertEqual(commands[2][0], "prune")
            self.assertEqual(commands[3], ("check",))

    def test_memory_disk_and_repack_reserve(self):
        with patch.object(Path, "read_text", return_value="MemAvailable: 100000 kB") as mem, \
                patch.object(backup.shutil, "disk_usage") as disk:
            with self.assertRaisesRegex(RuntimeError, "memory"):
                backup.check_resources(100, 10, "/docker", self.repo)
            mem.return_value = "MemAvailable: 3000000 kB"
            disk.return_value = SimpleNamespace(free=backup.RESERVE + backup.REPACK + 530)
            backup.check_resources(100, 10, "/docker")
            with self.assertRaisesRegex(RuntimeError, "space"):
                backup.check_resources(100, 10, "/docker", self.repo)
            disk.return_value.free += 1
            backup.check_resources(100, 10, "/docker", self.repo)

    def test_failed_checks_preserve_last_good_marker(self):
        (backup.ROOT / "release.lock").touch()
        app = backup.ROOT / "dev"
        (app / "deploy").mkdir(parents=True)
        (app / "deploy/storage.yml").touch()
        (app / ".env").touch()
        (app / "current").write_text("a" * 40)
        marker = backup.DATA / "backup-ok"
        marker.write_text("previous")
        with patch.object(backup, "local_snapshots", return_value=[]), \
                patch.object(backup, "sql", return_value="100|0"), \
                patch.object(backup, "run"), patch.object(backup, "check_resources"), \
                patch.object(backup, "rehearsal", return_value={}), patch.object(backup, "copy_objects"), \
                patch.object(backup, "upload", side_effect=RuntimeError("readback")) as upload, \
                patch.object(backup, "rotate_local", side_effect=RuntimeError("prune")) as rotate:
            with self.assertRaisesRegex(RuntimeError, "readback"):
                backup.backup("dev", self.remote)
            rotate.assert_not_called()
            self.assertEqual(marker.read_text(), "previous")
            upload.side_effect = None
            upload.return_value = "b" * 64
            with self.assertRaisesRegex(RuntimeError, "prune"):
                backup.backup("dev", self.remote)
            self.assertEqual(marker.read_text(), "previous")
            rotate.side_effect = None
            backup.backup("dev", self.remote)
            self.assertEqual(marker.read_text().strip(), "b" * 64)
            self.assertFalse((backup.DATA / "prod-backup-ok").exists())

    def test_notifications_do_not_expose_secrets_or_change_result(self):
        args = SimpleNamespace(env="dev", action="run", backend=None)
        send = Mock(side_effect=RuntimeError("private token"))
        grafana = Mock(return_value="https://grafana.dealdo.site/d/dealdo-dev?var-env=dev")
        with patch.dict(sys.modules, telegram_send=SimpleNamespace(send=send, grafana=grafana)), \
                patch.object(sys, "path", sys.path.copy()), \
                patch.object(backup, "open_repository", return_value=self.remote), \
                patch.object(backup, "backup") as make_backup:
            backup.execute(args)
            make_backup.side_effect = RuntimeError("private error")
            with self.assertRaisesRegex(RuntimeError, "private error"):
                backup.execute(args)
            for call, status in zip(send.call_args_list, ["✅", "❌"], strict=True):
                topic, text = call.args
                self.assertEqual(topic, "backup")
                self.assertIn("DEV", text)
                self.assertIn(status, text)
                self.assertNotIn("private", text)
                self.assertIn(grafana.return_value, text)
                self.assertEqual(call.kwargs["silent"], status == "✅")
            grafana.assert_called_with("dev", "backup")


if __name__ == "__main__":
    unittest.main()
