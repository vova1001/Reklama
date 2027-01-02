"""Generate disposable Prometheus validation rules from Grafana queries in CI."""
import json
from pathlib import Path

from report import QUERIES

rules = []
for path in sorted(Path("dashboards").glob("*.json")):
    board = json.loads(path.read_text())
    for panel in board["panels"]:
        for target in panel["targets"]:
            if target["datasource"]["uid"] == "prom":
                expr = (target["expr"].replace("$env", "dev").replace("$route", ".*")
                        .replace("$method", ".*").replace("$__range", "1h"))
                rules.append({"record": f"test_query_{len(rules)}", "expr": expr})
assert len(rules) >= 50
for key, expr in QUERIES.items():
    rules.append({"record": "daily_" + key, "expr": expr})
print(json.dumps(dict(groups=[dict(name="grafana",rules=rules)])))
