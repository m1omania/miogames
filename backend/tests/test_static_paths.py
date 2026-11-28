from urllib.parse import quote

import pytest
from fastapi.testclient import TestClient

from app import main


@pytest.fixture
def static_site(tmp_path, monkeypatch):
    public = tmp_path / "static"
    public.mkdir()
    (public / "index.html").write_text("<html>Solar pilot</html>")
    (public / "logo.svg").write_text("<svg></svg>")
    private = tmp_path / "private.txt"
    private.write_text("must not be served")
    (public / "external.txt").symlink_to(private)
    monkeypatch.setattr(main, "STATIC_DIR", public)
    # These requests don't need the database/background-service lifespan.
    return TestClient(main.app), private


def test_encoded_parent_path_cannot_read_outside_static(static_site):
    client, _ = static_site
    response = client.get("/..%2fprivate.txt")
    assert response.status_code == 404
    assert "must not be served" not in response.text


def test_encoded_absolute_path_cannot_read_outside_static(static_site):
    client, private = static_site
    response = client.get("/" + quote(str(private), safe=""))
    assert response.status_code == 404
    assert "must not be served" not in response.text


def test_symlink_cannot_read_outside_static(static_site):
    client, _ = static_site
    assert client.get("/external.txt").status_code == 404


def test_public_files_and_spa_routes_still_work(static_site):
    client, _ = static_site
    assert client.get("/logo.svg").text == "<svg></svg>"
    response = client.get("/wallet")
    assert response.status_code == 200
    assert "Solar pilot" in response.text
