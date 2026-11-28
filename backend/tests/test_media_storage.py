import asyncio
from datetime import datetime, timezone
import io

import boto3
from botocore.exceptions import ClientError
from botocore.stub import Stubber
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from starlette.datastructures import Headers, UploadFile

from app import main
from app.config import get_settings
from app.database import Base
from app.models.miogames import MiogamesPartner
from app.models.user import User
from app.services import media_storage, telegram_avatar_service
from app.services.miogames_partner_service import save_partner_logo

PNG = b"\x89PNG\r\n\x1a\nexample"


@pytest.fixture
def storage(tmp_path, monkeypatch):
    monkeypatch.setenv("MEDIA_STORAGE", "s3")
    monkeypatch.setenv("MEDIA_LOCAL_ROOT", str(tmp_path / "media"))
    monkeypatch.setenv("S3_BUCKET", "test-media")
    get_settings.cache_clear()
    client = boto3.client("s3", region_name="us-east-1", aws_access_key_id="test",
                          aws_secret_access_key="test", endpoint_url="https://s3.example.invalid")
    monkeypatch.setattr(media_storage, "s3_client", lambda: client)
    with Stubber(client) as stubber:
        yield stubber, tmp_path
        stubber.assert_no_pending_responses()
    get_settings.cache_clear()


@pytest.fixture
def db(tmp_path):
    engine = create_engine("sqlite:///" + str(tmp_path / "test.db"))
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session
    engine.dispose()


def test_logo_upload_roundtrip_preserves_url_without_local_files(storage, db):
    stubber, tmp_path = storage
    partner = MiogamesPartner(owner_user_id=1, name="Test", slug="test", pool_size=100,
                              ends_at=datetime.now(timezone.utc))
    db.add(partner)
    db.commit()
    # An upload must reach S3 before a durable URL is committed to PostgreSQL.
    stubber.add_response("put_object", {})
    upload = UploadFile(io.BytesIO(PNG), filename="logo.png",
                        headers=Headers({"content-type": "image/png"}))
    result = asyncio.run(save_partner_logo(db, partner, upload))
    assert result.logo_url.startswith("/media/partner-logos/")
    key = result.logo_url.removeprefix("/media/")
    stubber.add_response("get_object", {"Body": io.BytesIO(PNG), "ContentLength": len(PNG)},
                         {"Bucket": "test-media", "Key": key})
    response = TestClient(main.app).get(result.logo_url)
    assert response.status_code == 200
    assert response.content == PNG
    assert response.headers["content-type"] == "image/png"
    assert not (tmp_path / "media").exists()


def test_failed_upload_does_not_commit_a_broken_logo(storage, db):
    stubber, _ = storage
    partner = MiogamesPartner(owner_user_id=1, name="Test", slug="test", pool_size=100,
                              ends_at=datetime.now(timezone.utc), logo_url="https://example.invalid/old.png")
    db.add(partner)
    db.commit()
    stubber.add_client_error("put_object", "AccessDenied", http_status_code=403)
    upload = UploadFile(io.BytesIO(PNG), filename="logo.png",
                        headers=Headers({"content-type": "image/png"}))
    with pytest.raises(ClientError):
        asyncio.run(save_partner_logo(db, partner, upload))
    db.refresh(partner)
    assert partner.logo_url == "https://example.invalid/old.png"


def test_telegram_avatar_is_uploaded_and_remains_visible(storage, db, monkeypatch):
    stubber, tmp_path = storage
    user = User(email="avatar@example.invalid", display_name="Avatar", telegram_chat_id="123")
    db.add(user)
    db.commit()
    monkeypatch.setattr(telegram_avatar_service, "download_user_profile_photo", lambda _: b"jpeg-data")
    stubber.add_response("put_object", {})
    telegram_avatar_service.refresh_telegram_avatar(db, user, force=True)
    assert telegram_avatar_service.public_avatar_url(user) == f"/media/avatars/{user.id}.jpg"
    assert telegram_avatar_service.is_cached_avatar(user.telegram_photo_url, user.id)
    assert not (tmp_path / "media").exists()


def test_private_archives_and_traversal_are_not_served(storage):
    client = TestClient(main.app)
    for path in ["/media/archives/backup.db", "/media/avatars/secret.db",
                 "/media/avatars/subdir/photo.jpg", "/media/avatars/%2e%2e%2fbackup.jpg"]:
        assert client.get(path).status_code == 404


def test_missing_media_and_storage_failure_are_distinct(storage):
    stubber, _ = storage
    client = TestClient(main.app)
    stubber.add_client_error("get_object", "NoSuchKey", http_status_code=404)
    assert client.get("/media/avatars/1.jpg").status_code == 404
    stubber.add_client_error("get_object", "AccessDenied", http_status_code=403)
    assert client.get("/media/avatars/1.jpg").status_code == 503


def test_head_does_not_download_media(storage):
    stubber, _ = storage
    stubber.add_response("head_object", {"ContentLength": len(PNG)})
    response = TestClient(main.app).head("/media/partner-logos/1.png")
    assert response.status_code == 200
    assert response.content == b""
    assert int(response.headers["content-length"]) == len(PNG)


def test_local_storage_still_works(storage, monkeypatch):
    monkeypatch.setenv("MEDIA_STORAGE", "local")
    get_settings.cache_clear()
    media_storage.save_media("avatars", "42.jpg", b"jpeg")
    assert media_storage.media_exists("avatars", "42.jpg")
    response = TestClient(main.app).get("/media/avatars/42.jpg")
    assert response.status_code == 200
    assert response.content == b"jpeg"
