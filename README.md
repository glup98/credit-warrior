# Credit Warrior

Full-stack application for managing shared credit card expenses, billing cycles, dynamic installment schedules (*on-the-fly*), and person-based expense splitting with strict monetary precision.

## Project Structure

This monorepo consists of two primary applications:

- **[`api-credit-warrior/`](./api-credit-warrior)**: Backend REST API built with Python 3.12+, FastAPI, SQLAlchemy 2.0, Alembic, and PostgreSQL. Handles financial rules, amortization projections, maintenance fee proration, and query optimizations.
- **[`web-credit-warrior/`](./web-credit-warrior)**: Frontend client built with Next.js (App Router), React, TypeScript, and Tailwind CSS.

## Quick Start

Prerequisites: Python 3.12+, Node 20+, and a local PostgreSQL server.

Only want to run the app (no Python/Node setup)? Jump to [Run the Stack with Docker](#run-the-stack-with-docker).

```bash
make install   # Install API (uv/pip) and web (npm) dependencies
make db        # Create the local PostgreSQL user and database (needs sudo, once)
make migrate   # Apply pending database migrations
make dev       # Run API + web together with hot reload
```

`make dev` starts both processes with labeled logs (`[api]` / `[web]`); `Ctrl+C` stops both.

- API docs: <http://127.0.0.1:8000/docs>
- Web app: <http://127.0.0.1:3000>

## Production Mode

```bash
make build     # Compile check for the API + optimized Next.js bundle
make start     # uvicorn with 4 workers + next start
```

`make start` requires `make build` first; it refuses to run without a production bundle.

## Run the Stack with Docker

No Python, Node, or PostgreSQL required — only Docker.

```bash
make up     # Build the images and start db + migrations + api + web
make down   # Stop everything (database data stays in a volume)
```

| Service | Address | Notes |
|---------|---------|-------|
| web | <http://localhost:3000> | Next.js standalone server |
| api | <http://localhost:8000/docs> | FastAPI under uvicorn |
| db | `127.0.0.1:5433` | PostgreSQL 16; 5433 avoids a local PostgreSQL on 5432 |

Startup order is enforced by healthchecks: PostgreSQL becomes healthy → the one-shot `migrate` service runs `alembic upgrade head` → the API starts → the web app starts. Only loopback ports are published on the host.

Docker is for running the whole system, not for the development loop: `next dev` and `uvicorn --reload` inside containers are slow and flaky. Use `make dev` locally and `make up` to run the set.

Optional overrides: create a `.env` at the repository root (git-ignored) with any of `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`, `API_PORT`, `WEB_PORT`, `NEXT_PUBLIC_API_URL`. Defaults live in `compose.yaml`.

`API_PORT` and `WEB_PORT` are wired through: CORS origins follow `WEB_PORT`, and the browser API URL follows `API_PORT`. `make up` rebuilds the web image when that URL changes; a plain `docker compose up` reuses the previous build.

`NEXT_PUBLIC_API_URL` is baked into the browser bundle at build time, so it must be reachable **from the browser** (`http://localhost:8000`), never the internal `api:8000` name. Changing it requires `docker compose build web`.

Wipe the database as well: `docker compose down -v`.

## Deploy on the Home Server

The stack runs on the home server `mozzi`, reachable only over Tailscale (the API has no authentication). Setup, deploy, rollback, backups, and restore: [`deploy/mozzi/README.md`](./deploy/mozzi/README.md).

```bash
deploy/mozzi/deploy.sh             # build HEAD on this machine and run it on mozzi
deploy/mozzi/deploy.sh --rollback  # back to the previous images
```

## Monorepo Commands

| Command | What it does |
|---------|--------------|
| `make install` | Install API dependencies into `.venv` and web dependencies into `node_modules` |
| `make db` | Create the local PostgreSQL database, user, and schema permissions |
| `make migrate` | Apply pending Alembic migrations |
| `make dev` | Run both apps in development mode with hot reload |
| `make build` | Validate the backend and build the frontend bundle |
| `make start` | Run both apps in production mode |
| `make up` | Run the whole stack (db + api + web) in Docker |
| `make down` | Stop the Docker stack |
| `make logs` | Follow Docker logs |
| `make ps` | Show Docker service status |
| `make test` | Run the backend (pytest) and frontend (vitest) suites |
| `make lint` | Run ruff + mypy and Next.js lint + TypeScript checks |
| `make status` | Show whether each app is listening on its port |
| `make clean` | Remove local build caches (`.next`, `__pycache__`) |

## Running a Single App

Each application keeps its own tooling:

```bash
# Backend only
cd api-credit-warrior
make help        # install, dev, start, build, test, lint, format, migrate

# Frontend only
cd web-credit-warrior
npm run dev      # dev, build, start, lint, typecheck, test
```

## Architecture & Specifications

Refer to the internal system specifications and architecture constitution in:
- `api-credit-warrior/docs/constitution.md`
- `api-credit-warrior/specs/`
- `web-credit-warrior/specs/`
