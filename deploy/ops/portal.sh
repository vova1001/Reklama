#!/usr/bin/env bash
set -euo pipefail
# Replace only the exact old generated block, preserving unrelated sites.
python3 - "$1" "$2" <<'PY'
from pathlib import Path
import sys
src = Path(sys.argv[1]).read_text()
new = Path('portal.caddy').read_text()
previous = new[:new.index('\theader Referrer-Policy')] + new[new.index('\treverse_proxy'):]
src = src.replace(previous, new)
old = previous.replace('grafana.dealdo.site', 'admin.dev.dealdo.site')
if old in src:
    src = src.replace(old, '').replace('s3.dev.dealdo.site, s3.dealdo.site, admin.dealdo.site {',
        's3.dev.dealdo.site, admin.dev.dealdo.site, s3.dealdo.site, admin.dealdo.site {')
if 'admin.dev.dealdo.site {' in src or 's3.dev.dealdo.site, admin.dev.dealdo.site,' not in src:
    raise SystemExit('Unexpected Caddy admin routes')
if new not in src:
    if 'grafana.dealdo.site' in src:
        raise SystemExit('Unexpected Grafana route')
    src = src.rstrip() + '\n\n' + new
Path(sys.argv[2]).write_text(src)
PY
