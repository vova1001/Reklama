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
