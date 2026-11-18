"""Application configuration from environment variables."""
import os
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
        # On the shared Vercel project all envs are project-wide, so the CRM
        # reads its own vars under the CRM_ prefix (CRM_DATABASE_URL, ...).
        # The prefix is inactive locally: unset it there and keep plain names.
        env_prefix=os.environ.get("CRM_ENV_PREFIX", ""),
    )

    # App
    app_name: str = "TELE CRM"
    app_version: str = "1.0.0"
    debug: bool = False
    app_secret_key: str = "change-me-in-production"

    # Database
    database_url: str = "postgresql://tele_crm:tele_crm_secret@localhost:5432/tele_crm"

    # Redis
    redis_url: str = "redis://localhost:6379/0"

    # Encryption (Fernet key for session encryption)
    encryption_key: str = "change-me-generate-with-cryptography"

    # Uploaded files (promotion posters, voice notes...) — relative to backend dir
    instance_upload_root: str = "uploads"

    # Telegram API (server-side only)
    telegram_api_id: int = 0
    telegram_api_hash: str = ""

    # JWT
    jwt_secret_key: str = "change-me-in-production"
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 60
    jwt_refresh_token_expire_days: int = 7

    # CORS
    allowed_origins: str = "http://localhost:3000,http://localhost:80"

    # Rate Limiting
    login_rate_limit: int = 5
    api_rate_limit: int = 100

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.allowed_origins.split(",")]

    @property
    def is_production(self) -> bool:
        return not self.debug


@lru_cache()
def get_settings() -> Settings:
    """Get cached settings instance."""
    return Settings()
