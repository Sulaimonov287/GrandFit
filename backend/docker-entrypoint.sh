#!/bin/sh
set -e
mkdir -p /data/uploads /data/outbox /data/backups
# create the tables, then (optionally) the first platform super admin from env;
# an existing account is never changed, so a password changed on the site stays
python -c "from app.core.database import init_schema; added = init_schema(); print('schema: added', added) if added else None"
# moving to PostgreSQL: copy the old SQLite file into the EMPTY new database first,
# before anything (like the super admin below) creates rows; a non-empty database is never touched
if [ -n "$MIGRATE_FROM_SQLITE" ]; then
  python -c "from app.core.config import settings; from app.services.backup import migrate_from_sqlite; r = migrate_from_sqlite(settings.MIGRATE_FROM_SQLITE); print('sqlite import:', 'done, ' + str(sum(r.values())) + ' rows' if r else 'skipped (database already has data)')"
fi
if [ -n "$SUPERADMIN_EMAIL" ] && [ -n "$SUPERADMIN_PASSWORD" ]; then
  python create_superuser.py "$SUPERADMIN_EMAIL" "$SUPERADMIN_PASSWORD" "${SUPERADMIN_NAME:-Администратор}" --if-missing
fi
exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips '*'
