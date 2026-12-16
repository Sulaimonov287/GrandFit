# GrandFit: one container (React build is served by FastAPI)

# ---- 1. frontend build
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---- 2. backend
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DEBUG=false \
    DATABASE_URL=sqlite:////data/grandfit.db \
    UPLOAD_DIR=/data/uploads \
    EMAIL_OUTBOX_DIR=/data/outbox \
    BACKUP_DIR=/data/backups \
    PUSH_KEYS_FILE=/data/vapid.json \
    PAYMENTS_SANDBOX=false
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY backend/create_superuser.py backend/docker-entrypoint.sh ./
COPY --from=web /web/dist /app/frontend/dist
RUN chmod +x docker-entrypoint.sh && mkdir -p /data
VOLUME ["/data"]
EXPOSE 8000
ENTRYPOINT ["./docker-entrypoint.sh"]
