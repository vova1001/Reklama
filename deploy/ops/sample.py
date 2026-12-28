"""One host-side snapshot. No Docker API or raw logs shared with containers."""
import json
import math
import re
import os
from pathlib import Path
import shutil
import socket
import ssl
import subprocess
import time
import urllib.request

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


def event(line, service):
    try:
        row = json.loads(line)
    except ValueError:
        row = {}
    if not isinstance(row, dict):
        return None
    if service == "backend" and row.get("msg") == "http":
        path = str(row.get("path", "")).split("?")[0]
        if path == "/api/telemetry/js-error" and row.get("status") == 204:
            return dict(service="browser", event="js_error")
        group = next((p for p in ("/api/auth", "/api/admin", "/api/me", "/api/tasks", "/media") if path.startswith(p + "/") or path == p), "other")
        status, ms = row.get("status"), row.get("ms")
        if type(status) is int and 100 <= status <= 599 and type(ms) is int and 0 <= ms < 86400000:
            return dict(service=service, group=group, status=status, ms=ms)
    if str(row.get("level")).lower() in ("warn", "error", "fatal", "panic") or line.lstrip().startswith(("Error:", "⨯", "panic:")):
        return dict(service=service, event="error")
    return None


def sample(env):
    SERVICES = services(env)
    host = "dev.dealdo.site" if env == "dev" else "dealdo.site"
    now = int(time.time())
    cursor = DATA / f"last-{env}"
    since = max(now - 120, int(cursor.read_text()) if cursor.exists() else now - 60)
    values, events = [], []

    def metric(name, value, service=None):
        label = '{env="' + env + '"' + (f',service="{service}"' if service else '') + '}'
        values.append(f"dealdo_{name}{label} {float(value)}")

    def check(name, func):
        try:
            ok = bool(func())
        except Exception:
            ok = False
        metric("up", int(ok), name)
        if not ok:
            events.append(dict(service=name, event="check_failed"))

    def container(name):
        state = json.loads(run("docker", "inspect", "-f", "{{json .State}}", name))
        return state["Running"] and state.get("Health", {}).get("Status", "healthy") == "healthy"

    for service, name in SERVICES.items():
        check(service, lambda: container(name))
    try:
        stats = run("docker", "stats", "--no-stream", "--format", "{{.Name}} {{.CPUPerc}} {{.MemPerc}}", *SERVICES.values())
        for line in stats.splitlines():
            name, cpu, memory = line.split()
            service = next(k for k, v in SERVICES.items() if v == name)
            metric("cpu_percent", cpu.rstrip("%"), service)
            metric("memory_percent", memory.rstrip("%"), service)
    except Exception:
        events.append(dict(service="stats", event="error"))

    def db():
        query = "SELECT pg_database_size(current_database()),numbackends,deadlocks FROM pg_stat_database WHERE datname=current_database()"
        result = run("docker", "exec", SERVICES["db"], "psql", "-XAt", "-U", "ohvat", "-d", "ohvat", "-c", query)
        for key, value in zip(("db_bytes", "db_connections", "db_deadlocks"), result.split("|")):
            metric(key, value)
        return bool(result)

    def redis():
        info = run("docker", "exec", SERVICES["redis"], "redis-cli", "INFO")
        for line in info.splitlines():
            key, _, value = line.partition(":")
            if key in ("used_memory", "maxmemory", "connected_clients", "instantaneous_ops_per_sec", "evicted_keys"):
                metric("redis_" + key, value)
        return "used_memory:" in info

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
    check("postgres-query", db)
    check("redis-info", redis)
    check("tls", cert)
    for path in ("/healthz", "/", "/login"):
        check(path, lambda: https(path))
    disk = shutil.disk_usage(DATA)
    metric("disk_percent", 100 * disk.used / disk.total)
    backup = DATA / ("backup-ok" if env == "dev" else "prod-backup-ok")
    metric("backup_seconds", backup.stat().st_mtime if backup.exists() else 0)
    durations = []
    errors = 0
    for service in ("backend", "frontend", "edge"):
        if service not in SERVICES:
            continue
        with subprocess.Popen(["docker", "logs", "--since", str(since), "--until", str(now), "--tail", "10000", SERVICES[service]],
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace") as proc:
            for line in proc.stdout:
                item = event(line, service)
                if item:
                    if "ms" in item:
                        durations.append(item["ms"])
                        errors += int(item["status"] >= 500)
                    if len(events) < 500 or item.get("status", 500) >= 500:
                        events.append(item)
        metric("up", int(proc.returncode == 0), service + "-logs")
    metric("js_errors", sum(e.get("service") == "browser" for e in events))
    metric("requests", len(durations))
    metric("errors", errors)
    metric("rps", len(durations) / max(1, now - since))
    metric("p95_ms", sorted(durations)[math.ceil(len(durations)*.95)-1] if durations else 0)
    metric("sample_seconds", now)
    log = DATA / f"events/{env}.log"
    if log.exists() and log.stat().st_size > 8000000:
        log.replace(log.with_suffix(".old"))
    with log.open("a") as out:
        for item in events + [dict(service="collector", requests=len(durations), errors=errors)]:
            out.write(json.dumps(dict(item, sample=now)) + "\n")
    log.chmod(0o644)
    cursor.write_text(str(now))
    return values


def main():
    from concurrent.futures import ThreadPoolExecutor
    active = (ROOT / "prod/current").is_file()
    envs = ["dev", "prod"] if active else ["dev"]
    values = []
    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs = {env: pool.submit(sample, env) for env in envs}
        for env, job in jobs.items():
            try:
                values.extend(job.result())
            except Exception:
                values.append('dealdo_sample_seconds{env="' + env + '"} 0')
            values.append('dealdo_enabled{env="' + env + '"} 1')
    if not active:
        values.append('dealdo_enabled{env="prod"} 0')
    temp = DATA / "metrics/sample.tmp"
    temp.write_text("\n".join(values) + "\n")
    temp.chmod(0o644)
    os.replace(temp, temp.with_suffix(".prom"))


if __name__ == "__main__":
    main()
