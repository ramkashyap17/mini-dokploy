# Mini-Dokploy

A minimal PaaS-style control plane: provide a Git URL, Dockerfile path, and container port; Mini-Dokploy clones the repo, builds an image, runs it as a **Docker Swarm service**, and exposes it through **Traefik** on a generated `sslip.io` subdomain.

**Stack:** TypeScript · Next.js (Pages Router) · tRPC · SQLite · Drizzle · Better Auth · Docker Swarm services · Traefik (Docker/Swarm labels)

## Quick start (one command)

Requires [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker Engine) with Swarm support.

```bash
cp .env.example .env   # set BETTER_AUTH_SECRET (openssl rand -base64 32)
npm run stack:up
```

`stack:up` loads `.env` into the shell before `docker stack deploy` (Swarm does not read `.env` on its own).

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

Use **Starter templates** on the deployments page (whoami, demo-app, etc.) or push `examples/demo-app` to a Git host.

Example values:

| Field | Example |
|-------|---------|
| Git repo URL | `https://github.com/traefik/whoami.git` |
| Dockerfile path | `Dockerfile` |
| Exposed port | `80` |

After deploy succeeds, open the generated URL (`http://app-<id>.127.0.0.1.sslip.io`).

### Local development (without stack)

```bash
cp .env.example .env
# Set BETTER_AUTH_SECRET (openssl rand -base64 32)
npm install
npm run db:migrate
npm run dev
```

Open http://localhost:3000 — sign up or sign in (email + password). Each user only sees their own deployments.

You still need Docker socket access and Swarm for deploy actions to work.

### Tests

```bash
npm test
```

Unit tests cover Git URL normalization, Dockerfile heuristics, and Traefik custom-label validation.

### Auth & multi-tenancy

- **Better Auth** with email/password on `/api/auth/*`
- Sessions stored in the same SQLite database as deployments
- Every deployment has a `user_id`; all tRPC deploy APIs require a signed-in session
- Swarm service slugs remain globally unique (`app-…`); ownership is enforced in the control plane DB

## Architecture

```mermaid
flowchart LR
  UI[Next.js UI] --> tRPC[tRPC API]
  tRPC --> Auth[Better Auth]
  tRPC --> DB[(SQLite)]
  tRPC --> Queue[Deploy queue]
  Queue --> Deploy[Deploy worker]
  Deploy --> Git[git clone]
  Deploy --> Build[docker build]
  Deploy --> Svc[docker service create]
  Svc --> Swarm[Docker Swarm]
  Traefik[Traefik] --> Swarm
  Browser --> Traefik
  Traefik --> UserApp[User containers]
  UI --> WS[WebSocket logs]
  WS --> Deploy
```

| Component | Role |
|-----------|------|
| **Next.js + tRPC** | UI and API for create / list / redeploy / remove (auth-protected) |
| **Better Auth** | Email/password sign-up and sessions |
| **SQLite + Drizzle** | Users, sessions, and deployment metadata |
| **Deploy queue** | Limits concurrent builds per user and globally; dedupes jobs; optional timeout |
| **Deploy worker** | Pipeline: clone → build → create Swarm service |
| **Docker Swarm services** | Orchestration for Mini-Dokploy and each user app |
| **Traefik** | HTTP routing via service labels; `*.127.0.0.1.sslip.io` |
| **WebSocket** | Live build/deploy logs (`/api/logs?deploymentId=…`) |

### Deploy queue

Deploy and start jobs are queued instead of unbounded `void runDeploy()`:

- **Global concurrency** — `DEPLOY_MAX_CONCURRENT` (default `2`)
- **Per-user concurrency** — `DEPLOY_MAX_CONCURRENT_PER_USER` (default `1`)
- **Timeout** — `DEPLOY_TIMEOUT_MS` (default 45 minutes); superseded jobs stop updating status
- **Deduping** — the same deployment is not queued twice while pending or running

### Build / deploy logs (in-memory)

Log lines are stored **in the Node.js process memory** (ring buffer per deployment, not SQLite). They are broadcast over WebSocket and returned by `deployments.getLogs`. **Logs are lost when the control plane restarts** — suitable for demos, not long-term audit history.

### Routing labels

For each deployment with slug `app-abc123`, Traefik receives labels like:

- `traefik.http.routers.md-app-abc123.rule=Host(\`app-abc123.127.0.0.1.sslip.io\`)`
- `traefik.http.services.md-app-abc123.loadbalancer.server.port=<exposed port>`

**Custom labels** from the UI must use keys starting with `traefik.` only. You cannot override `traefik.enable` or this deployment’s router/service routing labels (host rule, entrypoints, load balancer port). Extra middleware or router options are allowed when they use other `traefik.*` keys.

### File layout

```
src/server/          API, DB, Docker, deploy pipeline, deploy queue
src/pages/           Next.js pages + tRPC handler
src/components/      UI (DeployForm, DeployList, StarterTemplates)
src/data/template.json   Starter template definitions
docker-compose.yml   Swarm stack (Traefik + Mini-Dokploy)
scripts/up.sh        One-command bootstrap
```

## Tradeoffs & what I'd build next

| Decision | Tradeoff |
|----------|----------|
| Docker Swarm services | Fits “Docker services” requirement; needs Swarm mode |
| In-container builds | Mounts `docker.sock`, packs `.dockerignore`-aware context tar, builds via dockerode → Engine `POST /build` |
| Build: Engine API vs `docker buildx` | Legacy builder via dockerode may fail on `RUN --mount=`; use whoami/demo-app for smoke tests, or add `docker buildx build` CLI |
| SQLite | Easy single-node state; not HA |
| In-memory logs | Fast for live UI; lost on restart — would persist to DB or object storage |
| Deploy queue (in-process) | Concurrency limits without Redis; not durable across restarts — would use Redis + workers for production |
| sslip.io | Zero DNS setup locally; not for production custom domains without real DNS + ACME |
| Shallow clone + docker build only | Repos needing pre-built `dist/` in Git may fail unless the Dockerfile builds from source |

**Next steps:**

- **`docker buildx build` for image builds** — full BuildKit (`RUN --mount=`, modern syntax)
- Authenticate WebSocket log streams (session or signed token)
- Persist deploy logs and job history
- Per-tenant network isolation
- Build cache and image registry (GHCR/ECR)
- HTTPS via Traefik + Let's Encrypt for real domains

## How AI tools were used

This project was scaffolded and implemented with **Cursor Agent** (Claude): architecture planning, file generation, Docker/Traefik/Swarm wiring, tRPC API, UI components, and README. AI was used to accelerate boilerplate and cross-check Traefik Swarm label conventions; Docker/Swarm behavior was validated against official docs patterns. Human review is still required before production use (socket access, security boundaries, resource limits).

## License

MIT
