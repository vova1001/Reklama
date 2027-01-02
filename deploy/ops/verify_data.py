"""Fail installation if an active deployment reports stale, absent or failed checks."""
import time
from sample import ROOT, DATA, services


def expected(group, env):
    names = services(env)
    if group == "sample":
        keys = set(names) | {"tls", "/healthz", "/", "/login", "/api/home", "/api/auth/config"}
        if "objects" in names:
            keys.add("s3-bucket")
        return keys
    return {"http-metrics", "postgres-query", "redis-info", "stats"} | {
        key + "-logs" for key in ("frontend", "backend", "edge") if key in names
    }


def verify(group, env, body, now):
    stamp = f'dealdo_{group}_seconds{{env="{env}"}} '
    prefix = "dealdo_up" if group == "sample" else "dealdo_live_up"
    checks = {f'{prefix}{{env="{env}",service="{key}"}}' for key in expected(group, env)}
    times = []
    for line in body.splitlines():
        if line.startswith(stamp):
            times.append(float(line[len(stamp):]))
        if line.startswith(prefix + '{env="' + env + '",'):
            name, value = line.rsplit(" ", 1)
            if float(value) != 1 or name not in checks:
                raise ValueError("Failed or unexpected check " + name)
            checks.remove(name)
    if len(times) != 1 or not 0 <= now - times[0] < 120:
        raise ValueError(f"Stale or missing timestamp for {group} {env}")
    if checks:
        raise ValueError("Missing checks " + ", ".join(sorted(checks)))


if __name__ == "__main__":
    for group in ("sample", "live"):
        body = (DATA / "metrics" / (group + ".prom")).read_text()
        for env in ["dev", "prod"]:
            if env == "prod" and not (ROOT / "prod/current").is_file():
                continue
            try:
                verify(group, env, body, time.time())
            except ValueError as exc:
                raise SystemExit(str(exc)) from None
    print("Local app, storage and resource checks passed")
