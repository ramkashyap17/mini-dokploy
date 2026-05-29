# Mini-Dokploy

A minimal PaaS-style control plane: provide a Git URL, Dockerfile path, and container port; Mini-Dokploy clones the repo, builds an image, runs it as a **Docker Swarm service**, and exposes it through **Traefik** on a generated `sslip.io` subdomain.

**Stack:** TypeScript · Next.js (Pages Router) · tRPC · SQLite · Drizzle · Docker Swarm services · Traefik (Docker/Swarm labels)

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
cp .env.example .env
# Set BETTER_AUTH_SECRET (openssl rand -base64 32)
npm install
npm run db:migrate
npm run dev
```

Open http://localhost:3000 — you will be asked to **sign up** or **sign in** (email + password via [Better Auth](https://www.better-auth.com/docs/installation)). Each user only sees and manages their own deployments.

You still need Docker socket access and Swarm for deploy actions to work.

### Auth & multi-tenancy

- **Better Auth** with email/password on `/api/auth/*`
- Sessions stored in the same SQLite database as deployments
- Every deployment has a `user_id`; all tRPC deploy APIs require a signed-in session
- Swarm service slugs remain globally unique (`app-…`); ownership is enforced in the control plane DB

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
| **Next.js + tRPC** | UI and API for create / list / redeploy / remove (auth-protected) |
| **Better Auth** | Email/password sign-up and sessions |
| **SQLite + Drizzle** | Users, sessions, and deployment metadata |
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
| In-container builds | Mini-Dokploy mounts `docker.sock`, packs a `.dockerignore`-aware context tar (outside the clone dir), and builds via **dockerode** → Engine **`POST /build`**. Swarm lifecycle (create/scale/remove) still uses the same socket/library. |
| Build: Engine API vs `docker buildx` | **`docker build` / `docker buildx build` (CLI)** use BuildKit by default on modern Docker (what you get on the host). **`POST /build` via dockerode** without the full BuildKit session protocol often hits the **legacy builder** (`Step N/M` logs, `RUN --mount` fails). BuildKit **does** have APIs (`/build?version=2` + session, or buildkitd gRPC), but dockerode’s `version: "2"` path is incomplete (gzip context upload → `unpigz: corrupted`). **We could use the CLI instead** — same socket, no architectural blocker — but the image is `node:alpine` without a `docker`/`buildx` binary today; that would mean installing the client, subprocess + log parsing, while keeping dockerode for Swarm. |
| SQLite | Easy single-node state; not HA — would move to Postgres for multi-instance control planes |
| Async fire-and-forget deploy | UI polls status; no job queue — would add Redis + workers for retries and concurrency limits |
| sslip.io | Zero DNS setup locally; not suitable for production custom domains without ACME + real DNS |
| Shallow clone + `docker build` only | Works for self-contained Dockerfiles (install deps, copy source, run). **Does not** ship pre-build steps or CI artifacts — repos whose Dockerfile expects files such as `dist/` from a prior compile (e.g. [hashicorp/http-echo](https://github.com/hashicorp/http-echo)) will fail unless those files exist in Git. Mini-Dokploy does not require a `dist` folder; that requirement comes from individual Dockerfiles. Prefer repos like [traefik/whoami](https://github.com/traefik/whoami) or `examples/demo-app` for smoke tests. |

**Next steps:**

- **`docker buildx build` for image builds** — full BuildKit (`RUN --mount=`, modern syntax) without broken API `version=2`
- Per-tenant namespaces / network isolation
- Build cache and image registry (GHCR/ECR) instead of local-only tags
- HTTPS via Traefik + Let's Encrypt for real domains
- Health checks and automatic rollback on failed deploys

## How AI tools were used

This project was scaffolded and implemented with **Cursor Agent** (Claude): architecture planning, file generation, Docker/Traefik/Swarm wiring, tRPC API, UI components, and README. AI was used to accelerate boilerplate and cross-check Traefik Swarm label conventions; Docker/Swarm behavior was validated against official docs patterns. Human review is still required before production use (socket access, security boundaries, resource limits).

## License

MIT
