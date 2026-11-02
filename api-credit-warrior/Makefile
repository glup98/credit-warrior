.PHONY: install dev start build test lint format migrate migrate-create help

# Ayuda por defecto
help:
	@echo "Comandos disponibles:"
	@echo "  make install         - Crea .venv si no existe e instala dependencias (uv o pip)"
	@echo "  make dev             - Inicia el servidor de desarrollo con hot-reload (tipo 'npm run dev')"
	@echo "  make start           - Inicia el servidor en modo producción"
	@echo "  make build           - Valida que el backend compile e importe (no hay bundling en Python)"
	@echo "  make test            - Ejecuta la suite de pruebas con pytest (tipo 'npm test')"
	@echo "  make lint            - Revisa el código con ruff y mypy (tipo 'npm run lint')"
	@echo "  make format          - Formatea el código automáticamente"
	@echo "  make migrate         - Aplica las migraciones pendientes a PostgreSQL"
	@echo "  make migrate-create  - Genera una nueva migración con Alembic (ej: make migrate-create m=\"nombre\")"

# Crea .venv si no existe e instala las dependencias del backend.
# Prefiere uv porque el .venv de este proyecto se creó con uv y no incluye pip.
install:
	@if [ ! -d .venv ]; then \
		if command -v uv >/dev/null 2>&1; then \
			echo "==> Creando .venv con uv (Python 3.12+)"; \
			uv venv --python 3.12 .venv; \
		else \
			echo "==> Creando .venv con python3.12"; \
			python3.12 -m venv .venv; \
		fi; \
	fi
	@if command -v uv >/dev/null 2>&1; then \
		uv pip install --python .venv/bin/python -e ".[dev]"; \
	else \
		.venv/bin/python -m ensurepip --upgrade >/dev/null 2>&1 || true; \
		.venv/bin/python -m pip install -e ".[dev]"; \
	fi

# Python no genera un bundle: compilamos el paquete y verificamos que importe.
build:
	.venv/bin/python -m compileall -q app
	.venv/bin/python -c "import app.main; print('backend OK')"

# Equivalente a 'npm run dev' (hot-reload al guardar cambios)
dev:
	.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# Equivalente a 'npm start' (producción)
start:
	.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 4

# Equivalente a 'npm test'
test:
	.venv/bin/pytest -v

# Equivalente a 'npm run lint'
lint:
	.venv/bin/ruff check .
	.venv/bin/mypy app

# Formateo automático de código
format:
	.venv/bin/ruff format .
	.venv/bin/ruff check --fix .

# Migraciones de base de datos (tipo 'npx prisma migrate dev' o 'npx typeorm migration:run')
migrate:
	.venv/bin/alembic upgrade head

migrate-create:
	@if [ -z "$(m)" ]; then \
		echo "Error: Debes especificar un mensaje. Ejemplo: make migrate-create m=\"add_new_table\""; \
		exit 1; \
	fi
	.venv/bin/alembic revision --autogenerate -m "$(m)"
