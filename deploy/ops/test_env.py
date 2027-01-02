import tempfile
import subprocess
from pathlib import Path
from unittest.mock import patch
import sample

with tempfile.TemporaryDirectory() as tmp:
    sample.ROOT = Path(tmp)
    sample.DATA = Path(tmp)
    (sample.DATA / 'metrics').mkdir()
    assert 'gateway' not in sample.services('prod')
    assert sample.services('prod')['backend'] == 'reklama-prod-backend-1'
    assert 'objects' not in sample.services('prod')
    (sample.ROOT / 'prod/deploy').mkdir(parents=True)
    (sample.ROOT / 'prod/deploy/storage.yml').touch()
    assert 'objects' in sample.services('prod')
    path = sample.DATA / 'metrics/sample.prom'
    with patch.object(sample, 'sample', side_effect=lambda env: ['test_' + env]):
        sample.main()
        assert 'test_prod' not in path.read_text()
        (sample.ROOT / 'prod/current').write_text('release')
        sample.main()
        assert {'test_dev','test_prod'} <= set(path.read_text().splitlines())

    # No external probes in these tests. Only report an installed export service.
    with patch.object(sample, "services", return_value={}), \
            patch.object(sample, "fetch", side_effect=[None, "bad JSON"] * 5), \
            patch.object(sample.socket, "create_connection", side_effect=OSError), \
            patch.object(sample.urllib.request, "urlopen", side_effect=OSError):
        for env, state, expected_failure in [
            ("dev", "LoadState=loaded\nActiveState=inactive", 0),
            ("prod", "ActiveState=failed\nLoadState=loaded", 1),
            ("prod", "LoadState=not-found\nActiveState=inactive", None),
            ("dev", FileNotFoundError(), None),
            ("prod", subprocess.CalledProcessError(1, "systemctl"), None),
        ]:
            with patch.object(sample, "run", side_effect=["active", "inactive", state]) as run:
                metrics = sample.sample(env)
                assert f'dealdo_up{{env="{env}",service="/api/home"}} 1.0' in metrics
                assert f'dealdo_up{{env="{env}",service="/api/auth/config"}} 0.0' in metrics
                assert run.call_args.args[2] == f"dealdo-activity@{env}.service"
                rows = [row for row in metrics if row.startswith("dealdo_activity_export_failed")]
                assert rows == ([] if expected_failure is None else [
                    f'dealdo_activity_export_failed{{env="{env}"}} {float(expected_failure)}'])
                assert f'dealdo_backup_failed{{env="{env}"}} 0.0' in metrics

# Partial snapshots must fail setup even when every remaining metric is green.
from verify_data import expected, verify

for env in ("dev","prod"):
    for group, prefix in [("sample", "dealdo_up"), ("live", "dealdo_live_up")]:
        names = expected(group, env)
        if env == "dev":
            assert ("s3-bucket" if group == "sample" else "edge-logs") in names
        else:
            assert "gateway" not in names and "edge-logs" not in names
        rows = [f'dealdo_{group}_seconds{{env="{env}"}} 1000']
        rows += [f'{prefix}{{env="{env}",service="{name}"}} 1.0' for name in sorted(names)]
        body = "\n".join(rows)
        verify(group, env, body, 1030)
        for data, now in [(body, 1120), (body, 999), ("\n".join(rows[:-1]), 1030),
                          ("\n".join(rows[1:]), 1030), (body.replace(" 1.0"," 0.0"), 1030),
                          (body+"\n"+rows[-1], 1030)]:
            try:
                verify(group, env, data, now)
            except ValueError:
                pass
            else:
                raise AssertionError("Invalid snapshot accepted")
