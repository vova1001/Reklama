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
    systemctl status dealdo-sample.timer --no-pager
    grep '^dealdo_up' data/metrics/sample.prom
    docker compose exec -T prometheus promtool query instant http://localhost:9090 'up'

To send a test message and enable Telegram, run bash /opt/reklama/ops/telegram.sh
and enter a dedicated bot token and numeric chat ID locally.
BackupStale stays active until an external backup job updates
/opt/reklama/ops/data/backup-ok after verified off-host database and object
backup. This stack does not perform backups. Test restores separately.

The sampler uses a bounded window of container logs (last 10k lines per service,
at most 120s). Rates, p95 and browser error counts are estimates. Browser reports
are untrusted. Loki receives selected fields only. Checks run on this host.
Use an independent external HTTPS monitor for host or network loss.

Point grafana.dealdo.site to 68.164.180.64 before installing. The installer
also migrates the original admin.dev route and keeps existing Grafana volumes.
The env selector filters metrics, events and alerts. VPS and monitoring
targets are shared. PROD starts sampling on the first successful prod/current
release marker, independent of container health. Before that it stays disabled.
The production backup marker is data/prod-backup-ok. Object storage checks
follow deploy/storage.yml. Selecting an environment is not an access boundary.
