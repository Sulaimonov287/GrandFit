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
    PAYMENTS_SANDBOX=false
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY backend/create_superuser.py backend/docker-entrypoint.sh ./
COPY --from=web /web/dist /app/frontend/dist
RUN chmod +x docker-entrypoint.sh && mkdir -p /data
VOLUME ["/data"]
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/', timeout=4)"
ENTRYPOINT ["./docker-entrypoint.sh"]
