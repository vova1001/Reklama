"""Run directly. RUN_RESOURCE_DOCKER_TEST=1 also tests isolated containers in CI."""
import os
import secrets
import subprocess
import time
import unittest

from resources import collect

DB = "4096|4|100|3|2|1|70|9|523|234|2"
REDIS = """# Clients
connected_clients:6
used_memory:42000
maxmemory:134217728
instantaneous_ops_per_sec:14
evicted_keys:0
keyspace_hits:120
keyspace_misses:17
total_error_replies:3
irrelevant_key:444
run_id:sensitive
"""
STATS = """test-db|103.21%|25.00%|384MiB / 1.5GiB
test-redis|0.00%|1.50%|4.8MiB / 320MiB
unrelated|30%|50%|20kB / 40kB"""


class TestResources(unittest.TestCase):
    def setUp(self):
        self.services = dict(db="test-db", redis="test-redis")
        self.metrics = {}
        self.checks = {}

    def metric(self, key, value, service=None):
        self.assertNotIn((key, service), self.metrics)
        self.metrics[key, service] = value

    def check(self, name, fn):
        try:
            self.checks[name] = fn()
        except subprocess.SubprocessError:
            self.checks[name] = False

    def snapshot(self, db=DB, redis=REDIS, stats=STATS):
        def run(*args):
            if "psql" in args:
                self.assertIn(self.services["db"], args)
                return db
            if "redis-cli" in args:
                self.assertIn(self.services["redis"], args)
                return redis
            self.assertEqual(args[:2], ("docker", "stats"))
            self.assertEqual(set(args[-2:]), set(self.services.values()))
            if isinstance(stats, Exception):
                raise stats
            return stats

        collect(self.services, run, self.metric, self.check)

    def test_snapshot(self):
        self.snapshot(redis=REDIS.replace("\n", "\r\n"))
        self.assertEqual(self.checks, {"postgres-query": True, "redis-info": True, "stats": True})
        self.assertEqual(self.metrics["memory_limit_bytes", "db"], 1536 * 1024**2)
        self.assertEqual(self.metrics["memory_bytes", "db"], 384 * 1024**2)
        self.assertEqual(self.metrics["cpu_percent", "db"], 103.21)
        self.assertEqual(self.metrics["memory_percent", "redis"], 1.5)
        self.assertEqual(self.metrics["db_cache_hits_total", None], 523)
        self.assertEqual(self.metrics["db_slow", None], 1)
        self.assertEqual(self.metrics["redis_total_error_replies", None], 3)
        self.assertNotIn(("redis_run_id", None), self.metrics)
        self.assertNotIn(("redis_irrelevant_key", None), self.metrics)
        self.assertNotIn(("cpu_percent", "unrelated"), self.metrics)

    def test_incomplete(self):
        self.snapshot(db="invalid", redis="NOAUTH Authentication required.",
                      stats="test-redis|NaN%|0.1%|12MB / 120MB\ntest-db|0%|0%|0B / 1GiB")
        self.assertFalse(any(self.checks.values()))
        self.assertEqual(self.metrics["memory_bytes", "db"], 0)
        self.assertNotIn(("memory_bytes", "redis"), self.metrics)

    def test_partial_docker_response(self):
        self.snapshot(stats=subprocess.CalledProcessError(1, ["docker"], STATS.splitlines()[1]))
        self.assertEqual(self.checks, {"postgres-query": True, "redis-info": True, "stats": False})
        self.assertEqual(self.metrics["memory_limit_bytes", "redis"], 320 * 1024**2)

    @unittest.skipUnless(os.getenv("RUN_RESOURCE_DOCKER_TEST") == "1", "optional live test")
    def test_live(self):
        from sample import run

        for service, image, options in [
            ("db", "postgres:16-alpine", ["-e", "POSTGRES_USER=ohvat",
                                          "-e", "POSTGRES_PASSWORD=" + secrets.token_hex(18)]),
            ("redis", "redis:7-alpine", []),
        ]:
            name = "dealdo-stats-" + secrets.token_hex(6)
            subprocess.run(["docker", "run", "--rm", "-d", "--network", "none",
                            "--memory", "256m", "--name", name, *options, image],
                           check=True, timeout=100)
            self.addCleanup(subprocess.run, ["docker", "rm", "-f", name], check=False, timeout=15)
            self.services[service] = name
        for _ in range(30):
            try:
                run("docker", "exec", self.services["db"], "pg_isready", "-h", "127.0.0.1", "-U", "ohvat")
                if run("docker", "exec", self.services["redis"], "redis-cli", "PING") == "PONG":
                    break
            except subprocess.SubprocessError:
                pass
            time.sleep(1)
        else:
            self.fail("database fixtures did not start")
        collect(self.services, run, self.metric, self.check)
        self.assertEqual(self.checks, {"postgres-query": True, "redis-info": True, "stats": True})
        self.assertGreater(self.metrics["db_bytes", None], 0)
        self.assertGreater(self.metrics["redis_used_memory", None], 0)
        self.assertGreater(self.metrics["memory_bytes", "db"], 0)


if __name__ == "__main__":
    unittest.main()
