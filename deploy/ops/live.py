"""Fast, independent telemetry. Never use raw URLs, user data or log lines as labels."""
from collections import Counter
import json
import math
import re
import subprocess
import time

from resources import collect
from sample import DATA, run, services, snapshot

METHODS = {"GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "OTHER"}
ROUTE = re.compile(r"unmatched|/(?:api|media)(?:/(?:[a-z0-9_-]+|\{[a-z]+\}))*/*")
BOUNDS = "0.005 0.01 0.025 0.05 0.1 0.25 0.5 1 2.5 5 10 30 60 +Inf".split()
HEADERS = ("# TYPE dealdo_http_requests_total counter",
           "# TYPE dealdo_http_duration_seconds histogram",
           "# TYPE dealdo_backend_5xx_total counter",
           "# TYPE dealdo_browser_reports_total counter")


def validate_route(method, route):
    if method not in METHODS or not isinstance(route, str) or len(route) > 160 or not ROUTE.fullmatch(route):
        raise ValueError("unexpected route template")


def count(n):
    if type(n) is not int or n < 0:
        raise ValueError("invalid count")
    return n


def render_http(rows, env):
    """Validate a whole snapshot before adding it to the shared textfile."""
    if not isinstance(rows, list) or len(rows) > 1024:
        raise ValueError("invalid snapshot")
    lines, seen = [], set()
    errors = browser = 0
    for row in rows:
        method, route = row["method"], row["route"]
        validate_route(method, route)
        if (method, route) in seen:
            raise ValueError("duplicate route")
        seen.add((method, route))
        labels = f'env="{env}",method="{method}",route="{route}"'
        total = 0
        for status, value in row["counts"].items():
            if not re.fullmatch("[1-5][0-9]{2}", status):
                raise ValueError("invalid response code")
            total += count(value)
            if status.startswith("5"):
                errors += value
            if route == "/api/telemetry/js-error" and status == "204":
                browser += value
            lines.append(f'dealdo_http_requests_total{{{labels},status="{status}"}} {value}')
        last = 0
        for bound in BOUNDS:
            current = count(row["buckets"][bound])
            if current < last:
                raise ValueError("invalid bucket order")
            lines.append(f'dealdo_http_duration_seconds_bucket{{{labels},le="{bound}"}} {current}')
            last = current
        seconds = row["sum"]
        if total != last or type(seconds) not in (int, float) or not math.isfinite(seconds) or seconds < 0:
            raise ValueError("inconsistent histogram")
        lines.extend([f'dealdo_http_duration_seconds_sum{{{labels}}} {seconds}',
                      f'dealdo_http_duration_seconds_count{{{labels}}} {total}'])
    lines.extend([f'dealdo_backend_5xx_total{{env="{env}"}} {errors}',
                  f'dealdo_browser_reports_total{{env="{env}"}} {browser}'])
    return lines


def event(line, service):
    try:
        row = json.loads(line)
    except (ValueError, RecursionError):
        row = {}
    if not isinstance(row, dict):
        return None
    item = dict(service=service)
    if service == "backend":
        if row.get("msg") == "Activity record failed":
            return dict(service="activity", event="record_failed")
        if row.get("msg") == "Sentry delivery failed":
            return dict(service="sentry", event="delivery_failed")
        if row.get("msg") == "Sentry accepted" and row.get("component") in ("go", "javascript"):
            return dict(service="sentry", event="accepted", component=row["component"])
        ref = row.get("support_id")
        if isinstance(ref, str) and re.fullmatch("[a-f0-9]{32}", ref):
            item["support_id"] = ref
        if row.get("msg") == "http":
            method, route = row.get("method"), row.get("route")
            try:
                validate_route(method, route)
            except (TypeError, ValueError):
                return None
            status, ms = row.get("status"), row.get("ms")
            if type(status) is not int or not 100 <= status <= 599 or type(ms) is not int or not 0 <= ms < 86400000:
                return None
            if route == "/api/telemetry/js-error" and status == 204:
                return dict(service="browser", event="js_error")
            return dict(item, method=method, route=route, status=status, ms=ms)
    if str(row.get("level")).lower() in ("warn", "error", "fatal", "panic") or line.lstrip().startswith(("Error:", "⨯", "panic:")):
        return dict(item, event="error")
    return None


def read_events(service, container, since, now, events, metric):
    # Collect a bounded sample. A flood of successes must not crowd out 5xx.
    lines = kept = dropped = 0
    with subprocess.Popen(["docker", "logs", "--since", str(since), "--until", str(now),
                           "--tail", "10000", container], stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT, text=True, errors="replace") as proc:
        for line in proc.stdout:
            lines += 1
            item = event(line, service)
            if not item:
                continue
            if item.get("status", 500) < 500:
                if kept >= 500:
                    dropped += 1
                    continue
                kept += 1
            events.append(item)
    metric("log_window_full", int(lines >= 10000), service)
    metric("log_sample_skipped", dropped, service)
    return proc.returncode == 0


def recent_errors(env, events, now):
    """Keep 5 minutes of counts by router template, including the first 5xx."""
    path = DATA / f"route-errors-{env}.json"
    previous = []
    if path.exists():
        try:
            for at, method, route, n in json.loads(path.read_text()):
                validate_route(method, route)
                if type(at) is int and now - 300 < at < now and count(n):
                    previous.append([at, method, route, n])
        except (ValueError, TypeError, RecursionError):
            # A damaged cache must not take down the independent HTTP metrics.
            previous = []
    batch = Counter((e["method"], e["route"]) for e in events if e.get("status", 0) >= 500)
    for (method, route), n in batch.items():
        validate_route(method, route)
        previous.append([now, method, route, n])
    if previous or path.exists():
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(previous))
        tmp.replace(path)
    totals = Counter()
    for _, method, route, n in previous:
        totals[method, route] += n
    return [f'dealdo_route_5xx_5m{{env="{env}",method="{method}",route="{route}"}} {n}'
            for (method, route), n in sorted(totals.items())]


def live(env):
    names = services(env)
    values, events = [], []
    now = int(time.time())
    cursor = DATA / f"last-{env}"
    since = max(now - 120, int(cursor.read_text()) if cursor.exists() else now - 15)

    def metric(name, value, service=None):
        label = f'env="{env}"'
        if service:
            label += f',service="{service}"'
        values.append(f'dealdo_{name}{{{label}}} {float(value)}')

    def check(name, func):
        try:
            ok = bool(func())
        except Exception:
            ok = False
        metric("live_up", int(ok), name)
        if not ok:
            events.append(dict(service=name, event="check_failed"))

    def backend():
        raw = run("docker", "exec", names["backend"], "wget", "-qO-", "http://127.0.0.1:9091/metrics")
        values.extend(render_http(json.loads(raw), env))
        return True

    check("http-metrics", backend)
    collect(names, run, metric, check)
    for service in ("backend", "frontend", "edge"):
        if service in names:
            check(service + "-logs", lambda: read_events(service, names[service], since, now, events, metric))
    metric("activity_record_failures", sum(e.get("event") == "record_failed" for e in events))
    metric("sentry_failures", sum(e.get("event") == "delivery_failed" for e in events))
    for component in ("go", "javascript"):
        metric("sentry_accepted", sum(e.get("component") == component for e in events), component)
    metric("observed_5xx", sum(e.get("status", 0) >= 500 for e in events))
    values.extend(recent_errors(env, events, now))
    metric("live_seconds", now)
    log = DATA / f"events/{env}.log"
    if log.exists() and log.stat().st_size > 8000000:
        log.replace(log.with_suffix(".old"))
    with log.open("a") as out:
        for item in events + [dict(service="collector", sample=now)]:
            out.write(json.dumps(dict(item, sample=now)) + "\n")
    log.chmod(0o644)
    cursor.write_text(str(now))
    return values


if __name__ == "__main__":
    snapshot("live", live, HEADERS)
