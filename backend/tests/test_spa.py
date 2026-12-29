from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import create_app


def test_spa_static_fallback_and_missing_paths(tmp_path: Path, monkeypatch) -> None:
    static_dir = tmp_path / "static"
    (static_dir / "assets").mkdir(parents=True)
    (static_dir / "index.html").write_text(
        "<!doctype html><html><body><div id='root'>Hisaab shell</div></body></html>",
        encoding="utf-8",
    )
    (static_dir / "assets" / "app.js").write_text("console.log('hisaab')", encoding="utf-8")
    (static_dir / "favicon.svg").write_text(
        "<svg xmlns='http://www.w3.org/2000/svg'/>", encoding="utf-8"
    )

    monkeypatch.setenv("STATIC_DIR", str(static_dir))
    get_settings.cache_clear()
    try:
        application = create_app()
        with TestClient(application, raise_server_exceptions=False) as client:
            root = client.get("/")
            assert root.status_code == 200
            assert "Hisaab shell" in root.text
            csp = root.headers["content-security-policy"]
            assert "script-src 'self'" in csp
            assert "style-src 'self'" in csp
            assert "font-src 'self'" in csp
            assert root.headers["x-content-type-options"] == "nosniff"
            assert root.headers["x-frame-options"] == "DENY"

            for route in (
                "/upload",
                "/reconcile",
                "/dashboard",
                "/categories",
                "/privacy-centre",
                "/privacy",
                "/security",
                "/terms",
                "/this-route-does-not-exist",
            ):
                response = client.get(route)
                assert response.status_code == 200, route
                assert "Hisaab shell" in response.text, route

            asset = client.get("/assets/app.js")
            assert asset.status_code == 200
            assert "hisaab" in asset.text

            assert client.get("/favicon.svg").status_code == 200
            assert client.get("/assets/missing.js").status_code == 404
            assert client.get("/missing.png").status_code == 404
            assert client.get("/api").status_code == 404
            assert client.get("/api/does-not-exist").status_code == 404
    finally:
        get_settings.cache_clear()
