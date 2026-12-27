import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.rate_limit import reset_rate_limits
from app.db.base import Base
from app.db.session import configure_sqlite_fk, get_db
from app.main import create_app

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


@pytest.fixture(autouse=True)
def _reset_rate_limits():
    reset_rate_limits()
    yield
    reset_rate_limits()


@pytest.fixture
def db_engine(tmp_path):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'test.db'}", connect_args={"check_same_thread": False}
    )
    configure_sqlite_fk(engine)
    Base.metadata.create_all(engine)
    yield engine
    engine.dispose()


@pytest.fixture
def db_sessionmaker(db_engine):
    return sessionmaker(
        bind=db_engine, autoflush=False, autocommit=False, expire_on_commit=False
    )


@pytest.fixture
def app(db_engine, db_sessionmaker):
    application = create_app()

    def override_get_db():
        db = db_sessionmaker()
        try:
            yield db
        finally:
            db.close()

    application.dependency_overrides[get_db] = override_get_db
    return application


@pytest.fixture
def client(app):
    with TestClient(app, raise_server_exceptions=False) as c:
        yield c


def start_private_session(client):
    response = client.post("/api/session/private")
    assert response.status_code == 201, response.text
    body = response.json()
    return body, {"X-CSRF-Token": body["csrf_token"]}


def upload_file(  # noqa: E501
    client,
    csrf_headers,
    path,
    *,
    kind="bank_statement",
    provider="auto",
    consent_version="2026-12-26",
    filename=None,
    pdf_password=None,
):
    headers = dict(csrf_headers)
    filename = filename or Path(path).name
    with open(path, "rb") as handle:
        files = {"file": (filename, handle, "application/octet-stream")}
        data = {"kind": kind, "provider": provider, "consent_version": consent_version}
        if pdf_password is not None:
            data["pdf_password"] = pdf_password
        return client.post("/api/documents", files=files, data=data, headers=headers)
