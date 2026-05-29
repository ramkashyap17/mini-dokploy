#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

if [[ -z "${BETTER_AUTH_SECRET:-}" ]]; then
  echo "Error: BETTER_AUTH_SECRET is not set." >&2
  echo "Copy .env.example to .env and set a secret: openssl rand -base64 32" >&2
  exit 1
fi

echo "==> Initializing Docker Swarm (if needed)..."
docker swarm init 2>/dev/null || true

echo "==> Building Mini-Dokploy image..."
docker build -t mini-dokploy:local .

echo "==> Deploying stack..."
docker stack deploy -c docker-compose.yml mini-dokploy

echo ""
echo "Mini-Dokploy UI:  http://dokploy.127.0.0.1.sslip.io"
echo "User apps:        http://app-<id>.127.0.0.1.sslip.io"
echo ""
echo "Wait ~30s for services to become ready, then open the UI."
