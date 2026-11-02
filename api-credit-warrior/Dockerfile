FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# The wheel build needs the package source and its readme (docs/constitution.md).
COPY pyproject.toml ./
COPY docs ./docs
COPY app ./app
RUN pip install --no-cache-dir .

# Alembic reads DATABASE_URL from the environment; migrations run as a
# separate one-shot container, not on API startup.
COPY alembic.ini ./
COPY alembic ./alembic

RUN useradd --create-home --uid 10001 appuser
USER appuser

EXPOSE 8000

# Inside a container the API must bind 0.0.0.0; the host still exposes it on
# 127.0.0.1 only (see compose.yaml ports).
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
