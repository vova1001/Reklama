"""One bounded, read-only snapshot of DealDo containers. No query text or keys."""
import re
import subprocess


_DB_FIELDS = (
    "db_bytes", "db_connections", "db_max_connections", "db_active",
    "db_lock_waits", "db_slow", "db_commits_total", "db_rollbacks_total",
    "db_cache_hits_total", "db_blocks_read_total", "db_deadlocks",
)

# Only client sessions in this database, excluding this probe. Slow is a gauge
# of queries currently running for over a second, not a slow-query counter.
_DB_QUERY = """
SELECT pg_database_size(current_database()), a.clients,
       current_setting('max_connections')::int, a.active, a.waiting, a.slow,
       d.xact_commit, d.xact_rollback, d.blks_hit, d.blks_read, d.deadlocks
FROM pg_stat_database d
CROSS JOIN (
    SELECT count(*) AS clients,
           count(*) FILTER (WHERE state = 'active') AS active,
           count(*) FILTER (WHERE wait_event_type = 'Lock') AS waiting,
           count(*) FILTER (WHERE state = 'active'
                            AND query_start < now() - interval '1 second') AS slow
    FROM pg_stat_activity
    WHERE datname = current_database() AND backend_type = 'client backend'
          AND pid <> pg_backend_pid()
) a
WHERE d.datname = current_database()
"""

_REDIS_FIELDS = {
    "used_memory", "maxmemory", "connected_clients", "instantaneous_ops_per_sec",
    "evicted_keys", "keyspace_hits", "keyspace_misses", "total_error_replies",
}


def _bytes(text):
    # docker stats rounds memory to a few significant digits.
    match = re.fullmatch(r"([0-9]+(?:\.[0-9]+)?)\s*([KMGTPE]?)(i?)B", text.strip(), re.I)
    if not match:
        raise ValueError("invalid Docker memory unit")
    amount, prefix, binary = match.groups()
    exponent = " KMGTPE".index(prefix.upper()) if prefix else 0
    return round(float(amount) * (1024 if binary else 1000) ** exponent)


def collect(services, run, metric, check):
    def postgres():
        row = run("docker", "exec", "-e", "PGOPTIONS=-c statement_timeout=3000",
                  services["db"], "psql", "-XAtw", "-U", "ohvat", "-d", "ohvat",
                  "-c", _DB_QUERY).split("|")
        if len(row) != len(_DB_FIELDS) or not all(v.isdecimal() for v in row):
            return False
        for key, value in zip(_DB_FIELDS, row):
            metric(key, int(value))
        return True

    def redis():
        info = run("docker", "exec", services["redis"], "redis-cli", "--raw", "INFO")
        values = {}
        for line in info.splitlines():
            key, _, value = line.partition(":")
            if key in _REDIS_FIELDS and value.isdecimal():
                values[key] = int(value)
        for key, value in values.items():
            metric("redis_" + key, value)
        return values.keys() == _REDIS_FIELDS

    def stats():
        remaining = {name: service for service, name in services.items()}
        try:
            rows = run("docker", "stats", "--no-stream", "--format",
                       "{{.Name}}|{{.CPUPerc}}|{{.MemPerc}}|{{.MemUsage}}", *services.values())
        except subprocess.CalledProcessError as exc:
            # One container may vanish during a release. Keep any valid peers.
            rows = exc.output or ""
        for row in rows.splitlines():
            try:
                name, cpu, memory, usage = row.split("|")
                if name not in remaining:
                    continue
                used, limit = map(_bytes, usage.split("/"))
                if not limit or not all(re.fullmatch(r"\d+(?:\.\d+)?%", p) for p in (cpu, memory)):
                    continue
            except (ValueError, OverflowError):
                continue
            service = remaining.pop(name)
            metric("cpu_percent", float(cpu[:-1]), service)
            metric("memory_percent", float(memory[:-1]), service)
            metric("memory_bytes", used, service)
            metric("memory_limit_bytes", limit, service)
        return not remaining

    check("postgres-query", postgres)
    check("redis-info", redis)
    check("stats", stats)
