#!/usr/bin/env bash
# Read-only inventory. No env files, container logs or IPs.
set -euo pipefail
docker compose version
nproc
free -h
df -h / "$(docker info --format '{{.DockerRootDir}}')"
docker system df
docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}'
ss -H -ltn | awk '{print $4}' | awk -F: '{print $NF}' | sort -nu
docker ps --format '{{.Ports}}' | grep -oE ':[0-9]+->' | sort -u || true
