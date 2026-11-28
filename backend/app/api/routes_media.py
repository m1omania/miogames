"""Serve only supported public images; the backing bucket remains private."""

import logging
from pathlib import Path

from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, HTTPException, Request, Response

from app.services.media_storage import MEDIA_TYPES, read_media

logger = logging.getLogger(__name__)
router = APIRouter()


@router.api_route("/media/{category}/{filename:path}", methods=["GET", "HEAD"])
def media(category: str, filename: str, request: Request):
    try:
        data, size = read_media(category, filename, head=request.method == "HEAD")
    except (FileNotFoundError, ValueError):
        raise HTTPException(status_code=404, detail="Media not found") from None
    except (BotoCoreError, ClientError):
        logger.error("Media storage request failed")
        raise HTTPException(status_code=503, detail="Media temporarily unavailable") from None
    return Response(
        content=data, media_type=MEDIA_TYPES[Path(filename).suffix],
        headers={"Content-Length": str(size), "Cache-Control": "public, max-age=300",
                 "X-Content-Type-Options": "nosniff"},
    )
