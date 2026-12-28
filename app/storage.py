import hashlib
import os
import secrets
from pathlib import Path

from fastapi import HTTPException, UploadFile


MAX_UPLOAD_BYTES = 10 * 1024 * 1024
ALLOWED_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg", ".tif", ".tiff"}
ALLOWED_MIME_TYPES = {
    "application/pdf",
    "image/png",
    "image/jpeg",
    "image/tiff",
}


def safe_upload_name(original_name: str) -> str:
    name = Path(original_name or "document").name
    name = "".join(char for char in name if char.isascii() and (char.isalnum() or char in "._- "))
    name = name.strip().replace(" ", "_")
    return name[:120] or "document"


def validate_upload(upload: UploadFile) -> tuple[str, str]:
    filename = safe_upload_name(upload.filename or "")
    suffix = Path(filename).suffix.lower()
    if suffix not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Unsupported file type")
    if not upload.content_type or upload.content_type.lower() not in ALLOWED_MIME_TYPES:
        raise HTTPException(status_code=400, detail="Unsupported content type")
    return filename, suffix


def store_upload(storage_dir: Path, upload: UploadFile) -> dict:
    filename, suffix = validate_upload(upload)
    storage_dir.mkdir(parents=True, exist_ok=True)
    random_name = f"{secrets.token_hex(16)}{suffix}"
    destination = storage_dir / random_name
    digest = hashlib.sha256()
    size = 0
    with destination.open("xb") as target:
        while chunk := upload.file.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_UPLOAD_BYTES:
                destination.unlink(missing_ok=True)
                raise HTTPException(status_code=413, detail="File exceeds the 10 MB limit")
            target.write(chunk)
    if size == 0:
        destination.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail="File is empty")
    with destination.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return {
        "filename": filename,
        "stored_name": random_name,
        "size": size,
        "mime": upload.content_type.lower(),
        "sha256": digest.hexdigest(),
        "path": str(destination.resolve()),
    }
