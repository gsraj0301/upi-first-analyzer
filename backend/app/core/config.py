from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "UPI-First Finance Analyzer"
    app_version: str = "0.1.0"
    environment: str = "development"
    database_url: str = "sqlite:///./dev.db"
    migration_database_url: str | None = None
    app_secret: str = "dev-only-change-me"
    static_dir: str = "./static"
    private_session_ttl_hours: int = 24
    account_session_ttl_days: int = 14
    account_retention_days: int = 30
    max_upload_bytes: int = 10 * 1024 * 1024
    max_rows_per_file: int = 5_000
    max_pdf_pages: int = 200
    match_window_days: int = 2
    refund_window_days: int = 14
    fuzzy_threshold: int = 85
    ruleset_version: str = "1.0"


@lru_cache
def get_settings() -> Settings:
    return Settings()
