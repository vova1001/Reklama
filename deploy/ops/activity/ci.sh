#!/usr/bin/env bash
# GitHub runner only. No app, production volume, Telegram or live credentials.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
python3 -B -m unittest discover
[[ ${GITHUB_ACTIONS:-} == true && ! -e /opt/reklama ]] || exit 1
sudo timeout 120 apt-get update -qq
sudo timeout 90 apt-get install -y --no-install-recommends age
python3 -B -m unittest -v test_vps_identity
tmp=$(mktemp -d)
prefix="dealdo-test-activity-$RANDOM-$$"
db="$prefix-dev-db-1"
trap 'timeout 30 docker rm -fv "$db" >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
timeout 120 docker run --rm -d --name "$db" --network none \
  -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_USER=ohvat postgres:16-alpine
for i in {1..45}; do
  if timeout 4 docker exec "$db" pg_isready -h 127.0.0.1 -U ohvat; then break; fi
  sleep 1
done
psql=(timeout 30 docker exec -i "$db" psql -X -qw -v ON_ERROR_STOP=1 -U ohvat -d ohvat)
sed '/^-- +goose Down/q' ../../../backend/migrations/00020_user_activity.sql | "${psql[@]}"
"${psql[@]}" <<'SQL'
ALTER TABLE user_activity ADD COLUMN never_export text DEFAULT 'not-part-of-the-audit';
INSERT INTO user_activity (id, occurred_at, user_id, source, action, object_type, status)
OVERRIDING SYSTEM VALUE SELECT i, '2026-02-28 00:00:00+00', 42, 'browser', 'view', 'page', 200
FROM generate_series(1001, 1, -1) AS i;
INSERT INTO user_activity (id, occurred_at, user_id, source, action, object_type, object_id, status)
OVERRIDING SYSTEM VALUE VALUES
    (1002,'2026-03-01 02:59:59.999999+03',42,'server','view','task',8,200),
    (1003,'2026-03-01 03:00:00+03',42,'server','view','task',8,200),
    (1004,'2026-02-27 23:59:59.999999+00',42,'server','view','task',8,200);
SQL
age-keygen -o "$tmp/identity" 2>/dev/null
timeout 120 python3 -B - "$tmp" "$prefix" <<'PY'
from datetime import datetime, timezone
import gzip
import json
from pathlib import Path
import subprocess
import sys

import export

work = Path(sys.argv[1])
export.DATA = work / "activity"
folder = export.DATA / "dev"
folder.mkdir(mode=0o700, parents=True)
key = work / "identity"
recipient = subprocess.check_output(["age-keygen", "-y", key], text=True).strip()
export.write_json(folder / "config.json", dict(start="2026-02-27", recipient=recipient, telegram=False))
now = datetime(2026, 3, 1, 0, 20, tzinfo=timezone.utc)
assert export.run("dev", prefix=sys.argv[2], now=now)
for day, expected in [("2026-02-27", 1), ("2026-02-28", 1002)]:
    path, = (folder / day).glob("*.age")
    meta = json.loads((folder / day / "meta.json").read_text())
    packed = subprocess.check_output(["age", "-d", "-i", key, path])
    events = [json.loads(row) for row in gzip.decompress(packed).splitlines()]
    assert len(events) == expected == meta["count"]
    assert meta["sha256"] == export.digest(path)
    assert all(row["occurred_at"].startswith(day) and "never_export" not in row for row in events)
    if expected > 1:
        assert [row["id"] for row in events] == list(range(1, 1003))
        assert events[0]["object_id"] is None and events[-1]["object_id"] == 8
PY

# Same disposable DB and real age key, with the network boundary replaced.
timeout 120 python3 -B - "$tmp" "$prefix" <<'PY'
from datetime import datetime, timezone
import gzip
import json
from pathlib import Path
import subprocess
import sys
from unittest.mock import patch

import export
import forum_files

work = Path(sys.argv[1])
export.DATA = work / "test_forum"
folder = export.DATA / "dev"
folder.mkdir(mode=0o700, parents=True)
key = work / "identity"
recipient = subprocess.check_output(["age-keygen", "-y", key], text=True).strip()
binding = dict(env="dev", recipient=recipient, topic="reports", bot_id=1234567,
               chat_id=-10012345, thread_id=8)
export.write_json(folder / "config.json", dict(start="2026-02-28", recipient=recipient,
                                               telegram=True, forum=binding))
now = datetime(2026, 3, 1, 0, 20, tzinfo=timezone.utc)
with patch.object(forum_files, "document", return_value=True) as deliver:
    assert export.run("dev", prefix=sys.argv[2], now=now)
    assert export.run("dev", prefix=sys.argv[2], now=now)
    deliver.assert_called_once()
    dest, name, data, caption = deliver.call_args.args
    assert name == "activity-dev-2026-02-28.jsonl.gz.age" and dest == binding
    assert data.startswith(forum_files.HEADER) and "1002" in caption
    packed = subprocess.check_output(["age", "-d", "-i", key], input=data)
    rows = [json.loads(row) for row in gzip.decompress(packed).splitlines()]
    assert len(rows) == 1002 and not any("never_export" in row for row in rows)
PY
