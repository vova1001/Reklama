"""Small fixed read-only smoke measurement for DealDo DEV. No redirects, retries or request backlog."""
from datetime import datetime, timezone
from http.client import HTTPSConnection
import json
import math
import os
import time

HOST = "dev.dealdo.site"
READS = [("/api/home", "categories"), ("/api/tasks?limit=5", "tasks")]


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def summary(label, data):
    if not data:
        return
    values = sorted(data)
    nums = [values[math.ceil(q*len(values))-1] for q in (0.50, 0.95, 0.99, 1)]
    print(f"RESULT {label} n={len(values)} p50={nums[0]:.1f} p95={nums[1]:.1f} p99={nums[2]:.1f} max={nums[3]:.1f} ms")


def read(conn, path, key):
    start = time.monotonic()
    conn.request("GET", path, headers={"User-Agent":"DealDo-DEV-ReadCheck/1", "Accept":"application/json"})
    response = conn.getresponse()
    if response.status != 200:
        raise SystemExit(f"STOP {now()} {path} HTTP {response.status}")
    body = response.read(524289)
    if len(body) > 524288 or response.getheader("Content-Type","").split(";")[0] != "application/json":
        raise SystemExit("STOP unexpected payload")
    result = json.loads(body)
    if not (result.get("status") == "ok" if key is None else isinstance(result.get(key),list)):
        raise SystemExit("STOP invalid response shape")
    elapsed = (time.monotonic() - start)*1000
    if elapsed > 1500:
        raise SystemExit("STOP latency over 1500 ms")
    return elapsed


def run(conn):
    read(conn, "/healthz", None)
    print("READY", now(), "DEV database check passed")
    time.sleep(12)
    total = []
    for rate in (1, 4, 8):
        period = 1/rate
        start = time.monotonic()
        print(f"BEGIN {now()} target={rate}rps")
        samples = []
        try:
            for i in range(120*rate):
                before = time.monotonic()
                if before >= start+120:
                    break
                samples.append(read(conn, *READS[i%2]))
                if len(samples) >= 5 and min(samples[-5:]) > 500:
                    raise SystemExit("STOP five consecutive slow reads")
                # One request at a time. Never catch up after delays.
                time.sleep(max(0, period - (time.monotonic()-before)))
        finally:
            sec = time.monotonic()-start
            print(f"END {now()} target={rate} duration={sec:.2f} achieved={len(samples)/sec:.2f}rps")
            summary("both",samples)
            for i,(path,_) in enumerate(READS):
                summary(path,samples[i::2])
        total.extend(samples)
        if len(samples) < 0.90*120*rate:
            raise SystemExit("STOP missed over 10 percent of target")
    summary("total", total)
    time.sleep(1)
    read(conn, "/healthz", None)
    print("DONE", now(), "post-check OK")


if __name__ == "__main__":
    if os.getenv("GITHUB_REPOSITORY") != "vova1001/Reklama" or os.getenv("GITHUB_REF") != "refs/heads/feature/30-dev-read-check":
        raise SystemExit("Reserved for the dedicated DEV validation branch")
    connection = HTTPSConnection(HOST, timeout=3)
    try:
        run(connection)
    finally:
        connection.close()
