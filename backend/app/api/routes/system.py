"""Super admin «Система»: server state, backups, error journal."""

import shutil
import tempfile
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import delete, func, select

from app.api.deps import DB, SuperAdmin
from app.core.config import settings
from app.core.database import engine
from app.models import ErrorEvent, PushSubscription, User
from app.services import backup, monitor

router = APIRouter(prefix="/platform/system", tags=["Super Admin"])

CONFIRM_WORD = "ВОССТАНОВИТЬ"


def _db_size() -> int | None:
    try:
        if engine.dialect.name == "sqlite":
            path = engine.url.database
            return Path(path).stat().st_size if path else None
        with engine.connect() as conn:
            return conn.exec_driver_sql("SELECT pg_database_size(current_database())").scalar()
    except Exception:
        return None


@router.get("", summary="Состояние сервера")
def system_status(_: SuperAdmin, db: DB):
    disk = shutil.disk_usage(backup.backup_dir())
    items = backup.list_backups()
    since = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    return {
        "version": settings.VERSION,
        "database": engine.dialect.name,
        "database_size": _db_size(),
        "started_at": monitor.STARTED_AT,
        "users": db.scalar(select(func.count(User.id))),
        "push_devices": db.scalar(select(func.count(PushSubscription.id))),
        "disk_free": disk.free,
        "disk_total": disk.total,
        "backups_count": len(items),
        "last_backup_at": items[0].created_at if items else None,
        "backup_keep_days": settings.BACKUP_KEEP_DAYS,
        "backup_hour": settings.BACKUP_HOUR,
        "errors_open": db.scalar(select(func.count(ErrorEvent.id)).where(ErrorEvent.resolved.is_(False))),
        "errors_today": db.scalar(select(func.coalesce(func.sum(ErrorEvent.count), 0)).where(ErrorEvent.last_seen >= since)),
    }


# ---------------------------------------------------------------- backups
@router.get("/backups", summary="Резервные копии")
def list_backups(_: SuperAdmin):
    return [b.__dict__ for b in backup.list_backups()]


@router.post("/backups", status_code=201, summary="Сделать резервную копию сейчас")
def make_backup(_: SuperAdmin):
    path = backup.create_backup("manual")
    backup.prune()
    return {"detail": "Резервная копия создана", "name": path.name}


@router.get("/backups/{name}", summary="Скачать резервную копию")
def download_backup(name: str, _: SuperAdmin):
    path = backup.resolve(name)
    if path is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Копия не найдена")
    return FileResponse(path, media_type="application/zip", filename=name)


@router.delete("/backups/{name}", status_code=204, summary="Удалить резервную копию")
def delete_backup(name: str, _: SuperAdmin):
    path = backup.resolve(name)
    if path is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Копия не найдена")
    path.unlink()


def _check_confirm(confirm: str) -> None:
    if confirm.strip().upper() != CONFIRM_WORD:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Для подтверждения введите слово {CONFIRM_WORD}")


@router.post("/backups/{name}/restore", summary="Восстановить все данные из копии")
def restore_backup(name: str, _: SuperAdmin, confirm: str = Form(...)):
    _check_confirm(confirm)
    path = backup.resolve(name)
    if path is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Копия не найдена")
    try:
        result = backup.restore_backup(path)
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    return {"detail": "Данные восстановлены. Текущие данные перед этим сохранены в копию «before-restore».", **result}


@router.post("/backups-upload/restore", summary="Восстановить из загруженного файла копии")
async def restore_uploaded(_: SuperAdmin, file: UploadFile = File(...), confirm: str = Form(...)):
    _check_confirm(confirm)
    with tempfile.NamedTemporaryFile(suffix=".zip", delete=False) as tmp:
        while chunk := await file.read(1024 * 1024):
            tmp.write(chunk)
        tmp_path = Path(tmp.name)
    try:
        result = backup.restore_backup(tmp_path)
    except (ValueError, KeyError, OSError) as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Файл не похож на копию GrandFit: {exc}") from exc
    except Exception as exc:  # zipfile.BadZipFile and friends
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Файл не похож на копию GrandFit") from exc
    finally:
        tmp_path.unlink(missing_ok=True)
    return {"detail": "Данные восстановлены из файла", **result}


# ---------------------------------------------------------------- errors
@router.get("/errors", summary="Журнал ошибок сервера")
def list_errors(_: SuperAdmin, db: DB, include_resolved: bool = False):
    stmt = select(ErrorEvent)
    if not include_resolved:
        stmt = stmt.where(ErrorEvent.resolved.is_(False))
    rows = db.scalars(stmt.order_by(ErrorEvent.last_seen.desc()).limit(200)).all()
    return [
        {
            "id": e.id,
            "source": e.source,
            "error_type": e.error_type,
            "message": e.message,
            "traceback": e.traceback,
            "count": e.count,
            "first_seen": e.first_seen,
            "last_seen": e.last_seen,
            "resolved": e.resolved,
        }
        for e in rows
    ]


@router.post("/errors/{error_id}/resolve", status_code=204, summary="Отметить ошибку исправленной")
def resolve_error(error_id: int, _: SuperAdmin, db: DB):
    e = db.get(ErrorEvent, error_id)
    if e:
        e.resolved = True
        db.commit()


@router.delete("/errors", status_code=204, summary="Очистить журнал")
def clear_errors(_: SuperAdmin, db: DB):
    db.execute(delete(ErrorEvent))
    db.commit()
