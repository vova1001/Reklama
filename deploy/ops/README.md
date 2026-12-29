# DealDo DEV + PROD monitoring

After successful DEV CD run as root in the matching dev checkout:

    bash deploy/ops/install.sh

This restarts edge once on first activation. The previous routes are saved at
/opt/reklama/ops/Caddyfile.before. Keep private files out of the checkout.
At https://grafana.dealdo.site sign in as techlead. Read the initial
password privately with the command below and change it in Grafana. Changing
.env afterwards does not rotate the stored Grafana password.

    sed -n 's/^OPS_PASSWORD=//p' /opt/reklama/ops/.env

Give each developer their own Viewer account in Grafana. DealDo roles have no
Grafana access. Inspect after two minutes:

    cd /opt/reklama/ops
    docker compose ps
    systemctl status dealdo-{sample,live}.timer --no-pager
    grep -E '^dealdo_(live_)?up' data/metrics/{sample,live}.prom
    docker compose exec -T prometheus promtool query instant http://localhost:9090 'up'

To send a test message and enable Telegram, run bash /opt/reklama/ops/telegram.sh
and enter a dedicated bot token and numeric chat ID locally.
BackupStale stays active until an external backup job updates
/opt/reklama/ops/data/backup-ok after verified off-host database and object
backup. This stack does not perform backups. Test restores separately.

## Live monitoring

The overview (/d/dealdo-dev) links to /d/dealdo-http. Select dev or prod, then
filter by method and route template. The left table shows counts by HTTP status
since this backend process started. The right table estimates volume in the
selected range. Increase/rate need multiple scrapes and can miss the first
request of a new series. The p95 and p99 graphs use histogram buckets.
Backend data includes internal API calls, excludes health probes and does not
cover requests that never reached Go (e.g. broken DNS, proxy or client network).

dealdo-live.timer runs every 15s. It reads a fixed loopback endpoint via docker
exec, PostgreSQL and Redis statistics, docker stats and sanitized event logs.
The backend metric port must stay private. Prometheus scrapes every 15s,
Grafana refreshes every 15s. Allow a few cycles. HTTPS checks run every minute.
The DB slow gauge counts active queries older than 1s at sampling time.
Memory is the Docker CLI estimate. Redis maxmemory and container RAM are distinct.
Activity includes monitoring traffic. PROD remains inactive before first release.

Use the 32-character X-Support-ID from a 5xx response in the support field.
This filters error logs, not graph labels. No user identity is included.
The app shows a code for supported API and upload errors when a header exists.
Error details stay on the host. Browser reports are untrusted (one per page).
Loki reads selected fields only, up to 10k lines/container per interval and
120s of history on catch-up, with at most 500 non-5xx HTTP rows per service.
High volume or container replacement can drop logs. Request counters are
independent of this sampling. Counters reset on backend restart.
The alerts include first observed 5xx, sustained slow routes (except long
polls and media), deadlocks, Redis errors and collector failures.
Use independent external monitoring for a complete VPS or network outage.

Point grafana.dealdo.site to 68.164.180.64 before installing. The installer
also migrates the original admin.dev route and keeps existing Grafana volumes.
The env selector filters metrics, events and alerts. VPS and monitoring
targets are shared. PROD starts sampling on the first successful prod/current
release marker, independent of container health. Before that it stays disabled.
The production backup marker is data/prod-backup-ok. Object storage checks
follow deploy/storage.yml. Selecting an environment is not an access boundary.
