"""
Photo upload (marketplace products).

The browser sends one image file (from the computer's files or the phone's gallery/camera).
The server never stores the raw bytes: Pillow opens the file, which proves it is a real image,
fixes the phone rotation, shrinks it and saves a fresh JPEG/PNG/WebP. This also drops the
metadata inside the photo (GPS location, device).
"""

import io
import uuid
from pathlib import Path

from fastapi import APIRouter, HTTPException, UploadFile, status
from PIL import Image, ImageOps, UnidentifiedImageError

from app.api.deps import MemberCtx
from app.core.config import settings

router = APIRouter(prefix="/uploads", tags=["Uploads"])

MAX_SIDE = 1600
Image.MAX_IMAGE_PIXELS = 50_000_000  # refuse "decompression bombs"
FORMATS = {"JPEG", "PNG", "WEBP", "GIF", "MPO", "BMP"}


def _read_limited(file: UploadFile) -> bytes:
    limit = settings.UPLOAD_MAX_MB * 1024 * 1024
    data = file.file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, f"Фото больше {settings.UPLOAD_MAX_MB} МБ")
    if not data:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Пустой файл")
    return data


@router.post("/images", status_code=201, summary="Загрузить фото (с компьютера или из галереи телефона)")
def upload_image(file: UploadFile, ctx: MemberCtx):
    data = _read_limited(file)
    try:
        img = Image.open(io.BytesIO(data))
        if img.format not in FORMATS:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Поддерживаются JPG, PNG, WebP и GIF")
        img.load()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Это не фото или формат не поддерживается (JPG, PNG, WebP)") from None

    img = ImageOps.exif_transpose(img)
    img.thumbnail((MAX_SIDE, MAX_SIDE))
    has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)
    if has_alpha:
        img, ext, opts = img.convert("RGBA"), "png", {"optimize": True}
    else:
        img, ext, opts = img.convert("RGB"), "jpg", {"quality": 85, "optimize": True, "progressive": True}

    folder = Path(settings.UPLOAD_DIR).resolve() / "products" / str(ctx.club_id)
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{uuid.uuid4().hex}.{ext}"
    img.save(folder / name, format="PNG" if ext == "png" else "JPEG", **opts)
    return {"url": f"/uploads/products/{ctx.club_id}/{name}", "width": img.width, "height": img.height}
