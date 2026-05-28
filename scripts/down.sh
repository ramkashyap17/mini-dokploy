#!/usr/bin/env bash
set -euo pipefail

docker stack rm mini-dokploy 2>/dev/null || true
echo "Stack removed. Volumes are kept (mini-dokploy-data, build-cache)."
