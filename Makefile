# Credit Warrior monorepo orchestration.
#   api-credit-warrior -> Python 3.12+ / FastAPI  (port 8000)
#   web-credit-warrior -> Next.js / Node 20      (port 3000)

SHELL := /bin/bash
.DEFAULT_GOAL := help

API_DIR := api-credit-warrior
WEB_DIR := web-credit-warrior

.PHONY: help install db migrate dev build start up down logs ps test lint status clean

help:
	@echo "Credit Warrior monorepo"
	@echo
	@echo "  make install   Install API (uv/pip) and web (npm) dependencies"
	@echo "  make db        Create the local PostgreSQL database and user (needs sudo)"
	@echo "  make migrate   Apply pending database migrations"
	@echo "  make dev       Run API + web with hot reload (Ctrl+C stops both)"
	@echo "  make build     Build production artifacts for both apps"
	@echo "  make start     Run both apps in production mode (run 'make build' first)"
	@echo "  make up        Run the whole stack in Docker (db + api + web)"
	@echo "  make down      Stop the Docker stack (keeps the database volume)"
	@echo "  make logs      Follow Docker logs"
	@echo "  make ps        Show Docker service status"
	@echo "  make test      Run both test suites"
	@echo "  make lint      Lint and typecheck both apps"
	@echo "  make status    Show which app is listening on its port"
	@echo "  make clean     Remove local build caches"

# Backend and frontend dependencies.
install:
	$(MAKE) --no-print-directory -C $(API_DIR) install
	npm --prefix $(WEB_DIR) install

# Local PostgreSQL database, user, and schema migrations.
db:
	./$(API_DIR)/scripts/setup_postgres.sh

migrate:
	$(MAKE) --no-print-directory -C $(API_DIR) migrate

# Development: uvicorn --reload + next dev, side by side.
dev:
	@./scripts/run.sh dev

# Production: compile check for the API, optimized bundle for the web app.
build:
	$(MAKE) --no-print-directory -C $(API_DIR) build
	npm --prefix $(WEB_DIR) run build

# Production: uvicorn workers + next start, side by side.
start:
	@test -f $(WEB_DIR)/.next/BUILD_ID || { \
		echo "error: no production build found. Run 'make build' first."; \
		exit 1; \
	}
	@./scripts/run.sh start

test:
	$(MAKE) --no-print-directory -C $(API_DIR) test
	npm --prefix $(WEB_DIR) test

# Full stack in containers: PostgreSQL + migrations + API + web.
up:
	docker compose up --build

down:
	docker compose down

logs:
	docker compose logs -f

ps:
	docker compose ps

lint:
	$(MAKE) --no-print-directory -C $(API_DIR) lint
	npm --prefix $(WEB_DIR) run lint
	npm --prefix $(WEB_DIR) run typecheck

status:
	@for entry in api:8000 web:3000; do \
		name=$${entry%%:*}; \
		port=$${entry##*:}; \
		if ss -ltn 2>/dev/null | grep -qE ":$$port[[:space:]]"; then \
			echo "  $$name is listening on port $$port"; \
		else \
			echo "  $$name is not listening on port $$port"; \
		fi; \
	done

clean:
	rm -rf $(WEB_DIR)/.next
	rm -f $(WEB_DIR)/tsconfig.tsbuildinfo
	find $(API_DIR)/app $(API_DIR)/tests -type d -name __pycache__ -prune -exec rm -rf {} +
