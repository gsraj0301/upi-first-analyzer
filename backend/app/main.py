import posixpath
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse

from app.api.routes.auth import router as auth_router
from app.api.routes.categories import router as categories_router
from app.api.routes.documents import router as documents_router
from app.api.routes.health import router as health_router
from app.api.routes.privacy import router as privacy_router
from app.api.routes.reconciliations import router as reconciliations_router
from app.core.config import get_settings
from app.core.errors import error_body, register_exception_handlers
from app.core.logging import install_pii_log_filter

CSP_HEADER = (
    "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; "
    "img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; "
    "base-uri 'self'; form-action 'self'"
)


class SPAStaticFiles(StaticFiles):
    """Serve built SPA files and fall back to index.html for client-side routes.

    Requests for missing API paths or files with an extension still return 404.
    """

    async def get_response(self, path: str, scope) -> object:
        try:
            return await super().get_response(path, scope)
        except HTTPException as exc:
            if exc.status_code != 404:
                raise
            base = posixpath.basename(path)
            if path == "api" or path.startswith("api/") or "." in base:
                raise
            return await super().get_response("index.html", scope)


def create_app() -> FastAPI:
    settings = get_settings()
    install_pii_log_filter()
    app = FastAPI(title=settings.app_name, version=settings.app_version)
    register_exception_handlers(app)

    @app.middleware("http")
    async def security_headers_and_caps(request, call_next):
        if request.method == "POST" and request.url.path == "/api/documents":
            content_length = request.headers.get("content-length")
            if content_length:
                try:
                    declared = int(content_length)
                except ValueError:
                    declared = 0
                if declared > settings.max_upload_bytes + 64 * 1024:
                    return JSONResponse(
                        status_code=422,
                        content=error_body(
                            "file_too_large",
                            "That file is larger than the 10 MB limit. "
                            "Please upload a smaller statement.",
                        ),
                    )
        response = await call_next(request)
        response.headers.setdefault("Content-Security-Policy", CSP_HEADER)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        response.headers["X-Frame-Options"] = "DENY"
        if settings.environment == "production":
            response.headers["Strict-Transport-Security"] = (
                "max-age=31536000; includeSubDomains"
            )
        if request.url.path.startswith("/api"):
            response.headers["Cache-Control"] = "no-store"
        return response

    app.include_router(health_router, prefix="/api")
    app.include_router(auth_router, prefix="/api")
    app.include_router(documents_router, prefix="/api")
    app.include_router(reconciliations_router, prefix="/api")
    app.include_router(categories_router, prefix="/api")
    app.include_router(privacy_router, prefix="/api")

    static_dir = Path(settings.static_dir)
    if static_dir.is_dir():
        app.mount("/", SPAStaticFiles(directory=static_dir, html=True), name="spa")
    else:

        @app.get("/", include_in_schema=False)
        def root() -> dict[str, str]:
            return {"service": "upi-finance-analyzer", "api": "/api/health"}

    return app


app = create_app()
