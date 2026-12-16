"""
Backups.

A backup is one .zip archive:
  meta.json            – format version, time, database kind, row counts
  tables/<name>.jsonl  – every row of every table, one JSON object per line
  uploads/...          – photos users uploaded

The format does not depend on the database, so the same archive restores into SQLite or
PostgreSQL. That is also how the platform moves from SQLite to PostgreSQL (see migrate_from_sqlite).
"""

from __future__ import annotations

import json
import logging
import os
import re
import tempfile
import threading
import zipfile
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from enum import Enum
from pathlib import Path

from sqlalchemy import Date, DateTime, Engine, MetaData, Numeric, Time, delete, func, insert, select, text
from sqlalchemy import Enum as SAEnum

import app.models  # noqa: F401  (all tables registered on Base.metadata)
from app.core.config import settings
from app.core.database import Base, engine

log = logging.getLogger("grandfit.backup")

FORMAT = 1
NAME_RE = re.compile(r"^grandfit-\d{8}-\d{6}(-[a-z-]+)?\.zip$")
CHUNK = 500
_lock = threading.Lock()  # one backup / restore at a time


def backup_dir() -> Path:
    d = Path(settings.BACKUP_DIR).resolve()
    d.mkdir(parents=True, exist_ok=True)
    return d


def _upload_root() -> Path:
    return Path(settings.UPLOAD_DIR).resolve()


# ---------------------------------------------------------------- (de)serialisation
def _dump_value(v):
    if isinstance(v, Enum):
        return v.name  # SQLAlchemy Enum columns store member names
    if isinstance(v, datetime | date | time):
        return v.isoformat()
    if isinstance(v, Decimal):
        return str(v)
    if isinstance(v, bytes):
        return v.hex()
    return v


def _load_value(col, v):
    if v is None:
        return None
    t = col.type
    if isinstance(t, DateTime):
        return datetime.fromisoformat(v)
    if isinstance(t, Date):
        return date.fromisoformat(v)
    if isinstance(t, Time):
        return time.fromisoformat(v)
    if isinstance(t, Numeric) and not isinstance(v, int | float):
        return Decimal(v)
    if isinstance(t, SAEnum) and t.enum_class is not None and isinstance(v, str):
        # accept both member names (our format) and values
        members = t.enum_class.__members__
        if v in members:
            return members[v]
        return t.enum_class(v)
    return v


def _tables(metadata: MetaData | None = None):
    return list((metadata or Base.metadata).sorted_tables)


# ---------------------------------------------------------------- create
def _dump(conn_engine: Engine, zf: zipfile.ZipFile) -> dict[str, int]:
    counts: dict[str, int] = {}
    with conn_engine.connect() as conn:
        for table in _tables():
            n = 0
            with tempfile.TemporaryFile("w+", encoding="utf-8") as tmp:
                try:
                    rows = conn.execute(select(table)).mappings()
                except Exception:  # table missing in an old database
                    conn.rollback()
                    continue
                for row in rows:
                    tmp.write(json.dumps({k: _dump_value(v) for k, v in row.items()}, ensure_ascii=False) + "\n")
                    n += 1
                tmp.seek(0)
                zf.writestr(f"tables/{table.name}.jsonl", tmp.read())
            counts[table.name] = n
    return counts


def create_backup(label: str = "", *, source: Engine | None = None, include_uploads: bool = True) -> Path:
    """Write a new archive into BACKUP_DIR and return its path."""
    with _lock:
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        suffix = f"-{label}" if label else ""
        target = backup_dir() / f"grandfit-{stamp}{suffix}.zip"
        part = target.with_suffix(".part")
        src = source or engine
        with zipfile.ZipFile(part, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
            counts = _dump(src, zf)
            files = 0
            root = _upload_root()
            if include_uploads and root.is_dir():
                for f in root.rglob("*"):
                    if f.is_file():
                        zf.write(f, f"uploads/{f.relative_to(root).as_posix()}")
                        files += 1
            meta = {
                "format": FORMAT,
                "created_at": datetime.now().isoformat(timespec="seconds"),
                "database": src.dialect.name,
                "tables": counts,
                "rows": sum(counts.values()),
                "uploads": files,
            }
            zf.writestr("meta.json", json.dumps(meta, ensure_ascii=False, indent=2))
        os.replace(part, target)
        log.info("backup created: %s (%d rows, %d files)", target.name, meta["rows"], files)
        return target


# ---------------------------------------------------------------- list / prune
@dataclass
class BackupInfo:
    name: str
    size: int
    created_at: datetime
    rows: int | None
    uploads: int | None
    database: str | None


def read_meta(path: Path) -> dict:
    try:
        with zipfile.ZipFile(path) as zf:
            return json.loads(zf.read("meta.json"))
    except Exception:
        return {}


def list_backups() -> list[BackupInfo]:
    out = []
    for p in backup_dir().glob("grandfit-*.zip"):
        if not NAME_RE.match(p.name):
            continue
        meta = read_meta(p)
        out.append(
            BackupInfo(
                name=p.name,
                size=p.stat().st_size,
                created_at=datetime.fromtimestamp(p.stat().st_mtime),
                rows=meta.get("rows"),
                uploads=meta.get("uploads"),
                database=meta.get("database"),
            )
        )
    return sorted(out, key=lambda b: b.created_at, reverse=True)


def resolve(name: str) -> Path | None:
    """Only plain archive names from BACKUP_DIR: no paths, no other files."""
    if not NAME_RE.match(name):
        return None
    p = backup_dir() / name
    return p if p.is_file() else None


def prune(keep_days: int | None = None, keep_min: int = 3) -> int:
    keep_days = settings.BACKUP_KEEP_DAYS if keep_days is None else keep_days
    items = list_backups()
    cutoff = datetime.now() - timedelta(days=keep_days)
    removed = 0
    for b in items[keep_min:]:
        if b.created_at < cutoff:
            (backup_dir() / b.name).unlink(missing_ok=True)
            removed += 1
    return removed


def daily_backup_due(now: datetime | None = None) -> bool:
    now = now or datetime.now()
    if now.hour < settings.BACKUP_HOUR:
        return False
    today = now.date()
    # the daily archive has no label: grandfit-YYYYMMDD-HHMMSS.zip
    return not any(b.created_at.date() == today and b.name.count("-") == 2 for b in list_backups())


# ---------------------------------------------------------------- restore
def _reset_sequences(conn) -> None:
    if conn.dialect.name != "postgresql":
        return
    for table in _tables():
        if "id" in table.c and table.c.id.primary_key:
            conn.execute(
                text(
                    f"SELECT setval(pg_get_serial_sequence('{table.name}', 'id'), "
                    f"COALESCE((SELECT MAX(id) FROM \"{table.name}\"), 0) + 1, false)"
                )
            )


def _restore_into(target: Engine, zf: zipfile.ZipFile) -> dict[str, int]:
    names = set(zf.namelist())
    counts: dict[str, int] = {}
    tables = _tables()
    with target.begin() as conn:
        if conn.dialect.name == "sqlite":
            conn.exec_driver_sql("PRAGMA foreign_keys=OFF")
        for table in reversed(tables):
            conn.execute(delete(table))
        for table in tables:
            member = f"tables/{table.name}.jsonl"
            if member not in names:
                continue
            cols = {c.name: c for c in table.columns}
            batch: list[dict] = []
            n = 0
            with zf.open(member) as fh:
                for line in fh:
                    if not line.strip():
                        continue
                    raw = json.loads(line)
                    batch.append({k: _load_value(cols[k], v) for k, v in raw.items() if k in cols})
                    if len(batch) >= CHUNK:
                        conn.execute(insert(table), batch)
                        n += len(batch)
                        batch = []
            if batch:
                conn.execute(insert(table), batch)
                n += len(batch)
            counts[table.name] = n
        _reset_sequences(conn)
        if conn.dialect.name == "sqlite":
            conn.exec_driver_sql("PRAGMA foreign_keys=ON")
    return counts


def _restore_uploads(zf: zipfile.ZipFile) -> int:
    root = _upload_root()
    root.mkdir(parents=True, exist_ok=True)
    n = 0
    for info in zf.infolist():
        if not info.filename.startswith("uploads/") or info.is_dir():
            continue
        rel = info.filename[len("uploads/") :]
        dest = (root / rel).resolve()
        if root not in dest.parents:  # zip-slip guard
            continue
        dest.parent.mkdir(parents=True, exist_ok=True)
        with zf.open(info) as src, open(dest, "wb") as out:
            out.write(src.read())
        n += 1
    return n


def validate_archive(path: Path) -> dict:
    with zipfile.ZipFile(path) as zf:
        meta = json.loads(zf.read("meta.json"))
        if meta.get("format") != FORMAT:
            raise ValueError("Неизвестный формат резервной копии")
        if not any(n.startswith("tables/") for n in zf.namelist()):
            raise ValueError("В архиве нет таблиц")
    return meta


def restore_backup(path: Path, *, target: Engine | None = None, safety_copy: bool = True) -> dict:
    """Replace ALL data with the archive. A safety copy of the current data is made first."""
    meta = validate_archive(path)
    if safety_copy:
        create_backup("before-restore")
    with _lock, zipfile.ZipFile(path) as zf:
        tgt = target or engine
        Base.metadata.create_all(bind=tgt)
        counts = _restore_into(tgt, zf)
        files = _restore_uploads(zf)
    log.warning("backup restored: %s (%d rows, %d files)", path.name, sum(counts.values()), files)
    return {"rows": sum(counts.values()), "uploads": files, "created_at": meta.get("created_at")}


# ---------------------------------------------------------------- SQLite -> PostgreSQL
def database_is_empty(target: Engine | None = None) -> bool:
    from app.models import User

    tgt = target or engine
    Base.metadata.create_all(bind=tgt)
    with tgt.connect() as conn:
        return (conn.execute(select(func.count()).select_from(User.__table__)).scalar() or 0) == 0


def migrate_from_sqlite(sqlite_path: str, target: Engine | None = None) -> dict | None:
    """One-time move: copy every row from the old SQLite file into an EMPTY current database.
    Does nothing when the current database already has users (safe to call on every start)."""
    from sqlalchemy import create_engine

    tgt = target or engine
    src_file = Path(sqlite_path)
    if tgt.dialect.name == "sqlite" or not src_file.is_file() or not database_is_empty(tgt):
        return None
    src = create_engine(f"sqlite:///{src_file.resolve().as_posix()}")
    try:
        Base.metadata.create_all(bind=src)  # old file may miss newer tables
        archive = create_backup("from-sqlite", source=src, include_uploads=False)
    finally:
        src.dispose()
    with zipfile.ZipFile(archive) as zf, _lock:
        counts = _restore_into(tgt, zf)
    log.warning("migrated %d rows from %s into %s", sum(counts.values()), src_file, tgt.dialect.name)
    return counts
