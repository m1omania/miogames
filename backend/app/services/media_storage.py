"""Durable media storage with stable application URLs and a private S3 bucket."""

from __future__ import annotations

from functools import lru_cache
import os
from pathlib import Path
import re

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

from app.config import get_settings

MEDIA_TYPES = {
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
    ".webp": "image/webp", ".gif": "image/gif",
}
MEDIA_MAX_BYTES = 2 * 1024 * 1024
_DIRECTORIES = {"avatars": "avatars", "partner-logos": "partner_logos"}


def media_key(category: str, filename: str) -> str:
    # Only image objects are exposed. In particular, archives/ is never routable.
    if category not in _DIRECTORIES or not re.fullmatch(r"[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp|gif)", filename):
        raise ValueError("Invalid media path")
    return f"{category}/{filename}"


def local_media_dir(category: str) -> Path:
    directory = _DIRECTORIES[category]
    configured = get_settings().media_local_root
    if configured:
        root = Path(configured)
    elif os.getenv("AMVERA") or (Path("/data").exists() and os.access("/data", os.W_OK)):
        root = Path("/data")
    else:
        root = Path(__file__).resolve().parents[2] / "data"
    result = root / directory
    result.mkdir(parents=True, exist_ok=True)
    return result


def uses_s3() -> bool:
    backend = get_settings().media_storage
    if backend not in ("local", "s3"):
        raise ValueError("MEDIA_STORAGE must be local or s3")
    return backend == "s3"


@lru_cache
def s3_client():
    settings = get_settings()
    if not all((settings.s3_endpoint_url, settings.s3_bucket,
                settings.s3_access_key_id, settings.s3_secret_access_key)):
        raise ValueError("Incomplete S3 media configuration")
    if not settings.s3_endpoint_url.startswith("https://"):
        raise ValueError("S3 endpoint must use HTTPS")
    return boto3.client(
        "s3", endpoint_url=settings.s3_endpoint_url, region_name=settings.s3_region,
        aws_access_key_id=settings.s3_access_key_id,
        aws_secret_access_key=settings.s3_secret_access_key,
        config=Config(signature_version="s3v4", connect_timeout=5, read_timeout=15,
                      retries={"max_attempts": 2, "mode": "standard"},
                      s3={"addressing_style": "virtual"},
                      request_checksum_calculation="when_required",
                      response_checksum_validation="when_required"),
    )


def _missing(exc: ClientError) -> bool:
    return exc.response.get("Error", {}).get("Code") in ("404", "NoSuchKey", "NotFound")


def save_media(category: str, filename: str, data: bytes) -> None:
    key = media_key(category, filename)
    if not data or len(data) > MEDIA_MAX_BYTES:
        raise ValueError("Media must contain between 1 byte and 2 MiB")
    if uses_s3():
        s3_client().put_object(
            Bucket=get_settings().s3_bucket, Key=key, Body=data,
            ContentType=MEDIA_TYPES[Path(filename).suffix],
            CacheControl="public, max-age=300", ACL="private",
        )
    else:
        (local_media_dir(category) / filename).write_bytes(data)


def media_exists(category: str, filename: str) -> bool:
    key = media_key(category, filename)
    if not uses_s3():
        return (local_media_dir(category) / filename).is_file()
    try:
        s3_client().head_object(Bucket=get_settings().s3_bucket, Key=key)
        return True
    except ClientError as exc:
        if _missing(exc):
            return False
        raise


def read_media(category: str, filename: str, *, head: bool = False) -> tuple[bytes, int]:
    key = media_key(category, filename)
    if not uses_s3():
        path = local_media_dir(category) / filename
        root = local_media_dir(category).resolve()
        if not path.resolve().is_relative_to(root):
            raise FileNotFoundError(key)
        size = path.stat().st_size
        if size > MEDIA_MAX_BYTES:
            raise ValueError("Media exceeds size limit")
        return (b"" if head else path.read_bytes()), size
    try:
        client = s3_client()
        method = client.head_object if head else client.get_object
        obj = method(Bucket=get_settings().s3_bucket, Key=key)
    except ClientError as exc:
        if _missing(exc):
            raise FileNotFoundError(key) from None
        raise
    try:
        size = int(obj["ContentLength"])
        if size > MEDIA_MAX_BYTES:
            raise ValueError("Media exceeds size limit")
        return (b"" if head else obj["Body"].read(MEDIA_MAX_BYTES + 1)), size
    finally:
        if "Body" in obj:
            obj["Body"].close()
