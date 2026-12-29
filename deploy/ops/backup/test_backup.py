import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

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


if __name__ == "__main__":
    unittest.main()
