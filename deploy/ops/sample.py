"""One host-side snapshot. No Docker API or raw logs shared with containers."""
import json
import re
import os
from pathlib import Path
import shutil
import socket
import ssl
import subprocess
import time
import urllib.request

from external.check import fetch

DATA = Path(__file__).resolve().parent / "data"
ROOT = Path("/opt/reklama")


def services(env):
    names = ["backend", "frontend", "redis", "db"]
    if env == "dev":
        names.append("gateway")
    if env == "dev" or (ROOT / env / "deploy/storage.yml").exists():
        names.append("objects")
    result = {s: f"reklama-{env}-{s}-1" for s in names}
    if env == "dev":
        result["edge"] = "dealdo-edge-edge-1"
    return result


def run(*args):
    return subprocess.check_output(args, timeout=7, text=True, stderr=subprocess.DEVNULL).strip()


def sample(env):
    SERVICES = services(env)
    host = "dev.dealdo.site" if env == "dev" else "dealdo.site"
    now = int(time.time())
    values = []
    def metric(name, value, service=None):
        label = '{env="' + env + '"' + (f',service="{service}"' if service else '') + '}'
        values.append(f"dealdo_{name}{label} {float(value)}")

    def check(name, func):
        try:
            ok = bool(func())
        except Exception:
            ok = False
        metric("up", int(ok), name)

    def container(name):
        raw = run("docker", "inspect", "-f", "{{.RestartCount}} {{json .State}}", name)
        restarts, body = raw.split(" ", 1)
        metric("container_restarts_total", int(restarts), service)
        state = json.loads(body)
        return state["Running"] and state.get("Health", {}).get("Status", "healthy") == "healthy"

    for service, name in SERVICES.items():
        check(service, lambda: container(name))

    def https(path):
        start = time.monotonic()
        with urllib.request.urlopen("https://" + host + path, timeout=5) as r:
            metric("latency_ms", (time.monotonic() - start) * 1000, path)
            return r.status == 200 and (json.load(r).get("status") == "ok" if path == "/healthz" else b"<html" in r.read(4096).lower())

    def cert():
        with socket.create_connection((host, 443), timeout=5) as sock:
            with ssl.create_default_context().wrap_socket(sock, server_hostname=host) as tls:
                metric("certificate_days", (ssl.cert_time_to_seconds(tls.getpeercert()["notAfter"]) - now) / 86400)
        return True

    def storage():
        ip = run("docker", "inspect", "-f", "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}", SERVICES["objects"])
        config = dict(line.split("=", 1) for line in (ROOT / env / ".env").read_text().splitlines() if line.startswith("STORAGE_"))
        bucket = config["STORAGE_BUCKET"]
        if not re.fullmatch(r"[a-z0-9.-]{3,63}", bucket):
            return False
        auth = config["STORAGE_ACCESS_KEY"] + ":" + config["STORAGE_SECRET_KEY"]
        if not re.fullmatch(r"[a-zA-Z0-9]+:[a-zA-Z0-9]+", auth) or not re.fullmatch(r"[0-9.]+", ip):
            return False
        return subprocess.check_output(["curl", "--noproxy", "*", "--max-time", "5", "-s", "-I",
            "-o", "/dev/null", "-w", "%{http_code}", "--aws-sigv4", "aws:amz:us-east-1:s3",
            "-H", "x-amz-content-sha256: e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            "--config", "-", f"http://{ip}:8333/{bucket}"], input=f'user = "{auth}"\n'.encode()) == b"200"

    if "objects" in SERVICES:
        check("s3-bucket", storage)
    check("tls", cert)
    for path in ("/healthz", "/", "/login"):
        check(path, lambda: https(path))
    for path in ("/api/home", "/api/auth/config"):
        check(path, lambda: fetch((host, path)) is None)
    disk = shutil.disk_usage(DATA)
    metric("disk_percent", 100 * disk.used / disk.total)
    backup = DATA / ("backup-ok" if env == "dev" else "prod-backup-ok")
    metric("backup_seconds", backup.stat().st_mtime if backup.exists() else 0)
    metric("integration_configured", int((ROOT / env / ".sentry-dsn").is_file()), "Sentry")
    metric("integration_configured", int((DATA / "sentry-issues" / f"{env}.json").is_file()), "SentryIssues")
    metric("integration_configured", int((DATA.parent / "alerts/token").is_file()), "Telegram")
    # Export health only. Account IDs and individual rule matches stay off Prometheus.
    for service, marker, checkpoint in [
        ("risk", DATA / f"risk/{env}.binding", DATA / f"risk/{env}.json"),
        ("sentry-issues", DATA / f"sentry-issues/{env}.json", DATA / f"sentry-issues/{env}.state"),
    ]:
        if marker.is_file():
            metric("monitor_last_success_seconds", checkpoint.stat().st_mtime if checkpoint.is_file() else 0, service)
    try:
        active = run("systemctl", "show", f"dealdo-backup@{env}.timer", "-p", "ActiveState", "--value")
        failed = run("systemctl", "show", f"dealdo-backup@{env}.service", "-p", "ActiveState", "--value")
    except (OSError, subprocess.SubprocessError):
        active = failed = "unknown"
    metric("integration_configured", int(active == "active"), "restic")
    metric("backup_failed", int(failed == "failed"))
    # Older hosts may have no export unit. A successful oneshot is normally inactive.
    try:
        state = run("systemctl", "show", f"dealdo-activity@{env}.service",
                    "-p", "LoadState", "-p", "ActiveState").splitlines()
        if "LoadState=loaded" in state:
            metric("activity_export_failed", int("ActiveState=failed" in state))
    except (OSError, subprocess.SubprocessError):
        pass
    metric("sample_seconds", now)
    return values


def snapshot(name, gather, headers=()):
    from concurrent.futures import ThreadPoolExecutor
    active = (ROOT / "prod/current").is_file()
    envs = ["dev", "prod"] if active else ["dev"]
    values = list(headers)
    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs = {env: pool.submit(gather, env) for env in envs}
        for env, job in jobs.items():
            try:
                values.extend(job.result())
            except Exception:
                values.append('dealdo_' + name + '_seconds{env="' + env + '"} 0')
            if name == "sample":
                values.append('dealdo_enabled{env="' + env + '"} 1')
    if not active and name == "sample":
        values.append('dealdo_enabled{env="prod"} 0')
    temp = DATA / f"metrics/{name}.tmp"
    temp.write_text("\n".join(values) + "\n")
    temp.chmod(0o644)
    os.replace(temp, temp.with_suffix(".prom"))


def main():
    snapshot("sample", sample)


if __name__ == "__main__":
    main()
