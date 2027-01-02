"""Public read-only checks from a host outside the DealDo VPS. No credentials."""
import argparse
import http.client
import json
import os
import ssl
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing

HOSTS = {"dev": "dev.dealdo.site", "prod": "dealdo.site"}
GRAFANA = "grafana.dealdo.site"
HTML = {"/": b'id="deal-heading"', "/login": b'id="t-start"'}
DELAYS = (0, 3, 8)


def validate(response, path):
    expected = 401 if path == "/api/user" else 200
    if response.status != expected:
        return f"HTTP {response.status}, expected {expected}"
    if path == "/api/user":
        return None
    limit = 2 * 1024 * 1024 if path in HTML or path == "/api/home" else 16384
    body = response.read(limit + 1)
    if len(body) > limit or response.length not in (0, None):
        return "oversized or truncated response"
    mime = response.getheader("Content-Type", "").partition(";")[0].strip().lower()
    if path in HTML:
        if mime != "text/html" or b"<html" not in body.lower() or HTML[path] not in body:
            return "missing page marker"
    else:
        data = json.loads(body)
        if mime != "application/json" or not isinstance(data, dict):
            return "invalid JSON response"
        if path == "/api/home":
            if not all(isinstance(data.get(key), list) for key in ("categories", "businessPlans", "creatorPlans", "faq")):
                return "invalid home data"
        elif path == "/api/auth/config":
            if not (isinstance(data.get("csrfToken"), str) and data["csrfToken"]
                    and all(type(data.get(key)) is bool for key in ("email", "google"))):
                return "invalid auth config"
        elif data.get("status" if path == "/healthz" else "database") != "ok":
            return "unhealthy JSON"
    return None


def fetch(target):
    host, path = target
    try:
        # A fresh connection for each path. No cookies, proxy, redirects or auth.
        with closing(http.client.HTTPSConnection(host, timeout=8, context=ssl.create_default_context())) as conn:
            conn.request("GET", path, headers={"User-Agent": "DealDo-Uptime/1", "Cache-Control": "no-cache"})
            return validate(conn.getresponse(), path)
    except ssl.SSLError:
        return "TLS verification or negotiation failed"
    except (OSError, http.client.HTTPException):
        return "connection failed"
    except (ValueError, RecursionError):
        return "invalid response"


def run(env, grafana=False):
    targets = []
    if env != "grafana":
        targets = [(HOSTS[env], path) for path in ("/healthz", "/", "/login", "/api/home", "/api/auth/config")]
    if grafana or env == "grafana":
        targets += [(GRAFANA, "/api/health"), (GRAFANA, "/api/user")]
    # Retry a complete round to require a consistent healthy result.
    with ThreadPoolExecutor(max_workers=len(targets)) as pool:
        for attempt, delay in enumerate(DELAYS, 1):
            if delay:
                time.sleep(delay)
            errors = {target: error for target, error in zip(targets, pool.map(fetch, targets)) if error}
            if not errors:
                print(f"{env} HTTPS passed: {len(targets)} checks, attempt {attempt}")
                return 0
            for (host, path), error in errors.items():
                print(f"Attempt {attempt} {host}{path}: {error}")
    if os.getenv("GITHUB_OUTPUT"):
        # Export only fixed paths from the last round, never response bodies or headers.
        with open(os.environ["GITHUB_OUTPUT"], "a") as out:
            print("failed_paths=" + ",".join(path for _, path in errors), file=out)
    return 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--env", required=True, choices=(*HOSTS, "grafana"))
    args = parser.parse_args()
    flag = os.environ.get("CHECK_GRAFANA", "").lower()
    if flag not in ("", "false", "true"):
        parser.error("CHECK_GRAFANA must be true or false")
    raise SystemExit(run(args.env, flag == "true"))
