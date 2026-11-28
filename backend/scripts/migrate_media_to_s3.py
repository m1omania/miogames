"""Copy a read-only legacy PVC into private Spaces and verify every object."""

import hashlib
import json
from pathlib import Path

from botocore.exceptions import ClientError

from app.config import get_settings
from app.services.media_storage import media_key, s3_client, uses_s3


def main():
    settings = get_settings()
    if not uses_s3() or settings.s3_bucket != "miogames-stage-media":
        raise RuntimeError("Unexpected media migration destination")
    root = Path("/legacy-data")
    if not root.is_dir():
        raise RuntimeError("Legacy PVC must be mounted read-only at /legacy-data")
    client = s3_client()
    report = {"bucket": settings.s3_bucket, "objects": []}
    for path in sorted(root.rglob("*")):
        if path.is_symlink():
            raise RuntimeError("Refusing symlink in legacy data")
        if not path.is_file() or "lost+found" in path.parts:
            continue
        relative = path.relative_to(root)
        category = {"avatars": "avatars", "partner_logos": "partner-logos"}.get(relative.parts[0])
        if category:
            if len(relative.parts) != 2:
                raise RuntimeError("Unexpected nested media directory")
            key = media_key(category, path.name)
        else:
            key = "archives/pvc-miogames-data/" + relative.as_posix()
        data = path.read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        try:
            existing = client.get_object(Bucket=settings.s3_bucket, Key=key)
        except ClientError as exc:
            if exc.response["Error"]["Code"] != "NoSuchKey":
                raise
        else:
            try:
                if existing["Body"].read() != data:
                    raise RuntimeError("Destination already contains different data: " + key)
            finally:
                existing["Body"].close()
        from mimetypes import guess_type
        client.put_object(Bucket=settings.s3_bucket, Key=key, Body=data, ACL="private",
                          ContentType=(guess_type(path.name)[0] or "application/octet-stream"),
                          Metadata={"sha256": digest})
        copied = client.get_object(Bucket=settings.s3_bucket, Key=key)
        try:
            assert hashlib.sha256(copied["Body"].read()).hexdigest() == digest
        finally:
            copied["Body"].close()
        report["objects"].append({"key": key, "bytes": len(data), "sha256": digest})
    if not any(x["key"].startswith("archives/pvc-miogames-data/backups/") for x in report["objects"]):
        raise RuntimeError("SQLite migration backup was not archived")
    print(json.dumps(report), flush=True)


if __name__ == "__main__":
    main()
