from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Single place to rename the product; the frontend reads the same PRODUCT_NAME env var.
    product_name: str = "InvoiceLens"
    environment: str = "development"

    database_url: str = "postgresql+asyncpg://invoicelens:invoicelens@localhost:5432/invoicelens"
    redis_url: str = "redis://localhost:6379/0"

    session_ttl_hours: int = 24 * 7
    demo_login_enabled: bool = True
    demo_upload_ttl_min: int = 60

    @property
    def secure_cookies(self) -> bool:
        return self.environment != "development"


@lru_cache
def get_settings() -> Settings:
    return Settings()
