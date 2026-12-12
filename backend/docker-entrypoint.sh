#!/bin/sh
set -e
mkdir -p /data/uploads /data/outbox
# create the tables, then (optionally) the platform super admin from env
python -c "from app.core.database import engine, Base; import app.models; Base.metadata.create_all(bind=engine)"
if [ -n "$SUPERADMIN_EMAIL" ] && [ -n "$SUPERADMIN_PASSWORD" ]; then
  python create_superuser.py "$SUPERADMIN_EMAIL" "$SUPERADMIN_PASSWORD" "${SUPERADMIN_NAME:-Администратор платформы}"
fi
exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips '*'
