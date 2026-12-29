from fastapi.testclient import TestClient

from app.config import settings


def test_startup_autoseeds_empty_db(monkeypatch):
    from app.main import app
    monkeypatch.setattr(settings, "auto_seed", True)
    with TestClient(app) as c:
        assert len(c.get("/api/cases", headers={"X-Demo-Token": "demo-viewer-token"}).json()) == 5
