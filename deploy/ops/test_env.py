import tempfile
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
