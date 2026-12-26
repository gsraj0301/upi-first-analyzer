from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health() -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "upi-finance-analyzer"
    assert body["ruleset_version"] == "1.0"


def test_root_information_when_no_spa() -> None:
    response = client.get("/")
    assert response.status_code == 200
    assert response.json()["api"] == "/api/health"
