# Mini-Dokploy

A minimal PaaS-style control plane: provide a Git URL, Dockerfile path, and container port; Mini-Dokploy clones the repo, builds an image, runs it as a **Docker Swarm service**, and exposes it through **Traefik** on a generated `sslip.io` subdomain.

**Stack:** TypeScript · Next.js (Pages Router) · tRPC · SQLite · Drizzle · Docker Swarm services · Traefik (Docker/Swarm labels)

## Quick start (one command)

Requires [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker Engine) with Swarm support.

```bash
npm run stack:up
```

This will:

1. `docker swarm init` (no-op if already initialized)
2. Build the `mini-dokploy:local` image
3. Deploy the `mini-dokploy` stack (Traefik + Mini-Dokploy UI)

Open the UI: **http://dokploy.127.0.0.1.sslip.io**

Tear down:

```bash
npm run stack:down
```

### Try a deployment

Push `examples/demo-app` to a Git host, or use any public repo with a Dockerfile.

Example values:

| Field | Example |
|-------|---------|
| Git repo URL | `https://github.com/you/mini-dokploy-demo.git` |
| Dockerfile path | `Dockerfile` |
| Exposed port | `3000` |

After deploy succeeds, open the generated URL (`http://app-<id>.127.0.0.1.sslip.io`).

### Local development (without stack)

```bash
npm install
npm run db:migrate
npm run dev
```

Open http://localhost:3000. You still need Docker socket access and Swarm for deploy actions to work.

## Architecture

```mermaid
flowchart LR
  UI[Next.js UI] --> tRPC[tRPC API]
  tRPC --> DB[(SQLite)]
  tRPC --> Deploy[Deploy worker]
  Deploy --> Git[git clone]
  Deploy --> Build[docker build]
  Deploy --> Svc[docker service create]
  Svc --> Swarm[Docker Swarm]
  Traefik[Traefik] --> Swarm
  Browser --> Traefik
  Traefik --> UserApp[User containers]
```

| Component | Role |
|-----------|------|
| **Next.js + tRPC** | UI and API for create / list / redeploy / remove |
| **SQLite + Drizzle** | Deployment metadata and status |
| **Deploy worker** | Async pipeline: clone → build → create Swarm service |
| **Docker Swarm services** | Orchestration for Mini-Dokploy and each user app (not `docker run`, not per-app Compose files) |
| **Traefik** | HTTP routing via service labels; `*.127.0.0.1.sslip.io` |
| **WebSocket** | Live build/deploy logs (`/api/logs?deploymentId=…`) |

### Routing labels

For each deployment with slug `app-abc123`, Traefik receives labels like:

- `traefik.http.routers.md-app-abc123.rule=Host(\`app-abc123.127.0.0.1.sslip.io\`)`
- `traefik.http.services.md-app-abc123.loadbalancer.server.port=<exposed port>`

Optional custom labels from the UI are merged on top.

### File layout

```
src/server/     API, DB, Docker, deploy pipeline
src/pages/      Next.js pages + tRPC handler
src/components/ UI
docker-compose.yml   Swarm stack (Traefik + Mini-Dokploy)
scripts/up.sh        One-command bootstrap
```

## Tradeoffs & what I'd build next

| Decision | Tradeoff |
|----------|----------|
| Docker Swarm services | Fits “Docker services” requirement; needs Swarm mode; simpler than Kubernetes, less common than raw Compose on a single host |
| In-container builds | Mini-Dokploy mounts `docker.sock` and builds on the host daemon — simple but not isolated; production would use dedicated builders (BuildKit, remote runners) |
| SQLite | Easy single-node state; not HA — would move to Postgres for multi-instance control planes |
| Async fire-and-forget deploy | UI polls status; no job queue — would add Redis + workers for retries and concurrency limits |
| sslip.io | Zero DNS setup locally; not suitable for production custom domains without ACME + real DNS |

**Next steps:**

- **BetterAuth** for multi-tenant auth (users own deployments)
- Per-tenant namespaces / network isolation
- Build cache and image registry (GHCR/ECR) instead of local-only tags
- HTTPS via Traefik + Let's Encrypt for real domains
- Health checks and automatic rollback on failed deploys

## How AI tools were used

This project was scaffolded and implemented with **Cursor Agent** (Claude): architecture planning, file generation, Docker/Traefik/Swarm wiring, tRPC API, UI components, and README. AI was used to accelerate boilerplate and cross-check Traefik Swarm label conventions; Docker/Swarm behavior was validated against official docs patterns. Human review is still required before production use (socket access, security boundaries, resource limits).

## License

MIT
