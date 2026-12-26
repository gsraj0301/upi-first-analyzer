from fastapi import APIRouter

from app import __version__
from app.core.config import get_settings

router = APIRouter(tags=["health"])


@router.get("/health")
def health() -> dict[str, str]:
    settings = get_settings()
    return {
        "status": "ok",
        "service": "upi-finance-analyzer",
        "version": __version__,
        "environment": settings.environment,
        "ruleset_version": settings.ruleset_version,
    }
