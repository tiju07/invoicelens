from decimal import Decimal
from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKENDS = ("anthropic_vlm", "azure_openai_vlm", "ocr_llm", "vllm_vlm", "fake")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Single place to rename the product; the frontend reads the same PRODUCT_NAME env var.
    product_name: str = "InvoiceLens"
    environment: str = "development"

    database_url: str = "postgresql+asyncpg://invoicelens:invoicelens@localhost:5432/invoicelens"
    redis_url: str = "redis://localhost:6379/0"

    s3_endpoint: str | None = None  # None = AWS S3
    s3_region: str = "ap-south-1"
    s3_bucket: str = "invoicelens"
    s3_access_key: SecretStr | None = None
    s3_secret_key: SecretStr | None = None

    session_ttl_hours: int = 24 * 7
    demo_login_enabled: bool = True
    demo_upload_ttl_min: int = 60

    anthropic_api_key: SecretStr | None = None

    vlm_model_frontier: str = "claude-sonnet-5-5"
    llm_model_fast: str = "claude-haiku-5-5"
    # None = the model's default effort. Kept configurable so the benchmark can sweep it.
    anthropic_effort: str | None = None

    azure_openai_endpoint: str | None = None
    azure_openai_api_key: SecretStr | None = None
    azure_openai_deployment: str | None = None
    azure_openai_api_version: str | None = None

    vllm_base_url: str | None = None
    vllm_model: str | None = None
    vllm_api_key: SecretStr | None = None
    # Modal L4 list price (https://modal.com/pricing, read 2026-11-07): $0.000222/s.
    vllm_gpu_usd_per_hour: Decimal = Decimal("0.7992")

    default_backend: str = "fake"
    agreement_backend: str | None = None  # optional second backend for agreement scoring
    auto_approve_min_confidence: float = 0.9
    repair_enabled: bool = True

    max_upload_mb: int = 10
    max_pages_demo: int = 5
    max_pages: int = 20
    render_dpi: int = 300
    model_image_max_px: int = 1568
    rate_limit_uploads_per_hour: int = 10
    rate_limit_logins_per_15min: int = 10
    daily_budget_usd: Decimal = Decimal(3)
    job_timeout_s: int = 300

    benchmarks_path: Path = Path(__file__).parent.parent / "benchmarks" / "summary.json"

    @field_validator(
        "s3_endpoint", "s3_access_key", "s3_secret_key", "anthropic_api_key", "anthropic_effort",
        "azure_openai_endpoint", "azure_openai_api_key", "azure_openai_deployment",
        "azure_openai_api_version", "vllm_base_url", "vllm_model", "vllm_api_key",
        "agreement_backend", mode="before",
    )  # fmt: skip
    @classmethod
    def _blank_is_unset(cls, v: object) -> object:
        """`KEY=` in .env (as .env.example ships) means "not configured", not an empty secret."""
        return None if v == "" else v

    @property
    def secure_cookies(self) -> bool:
        return self.environment != "development"


@lru_cache
def get_settings() -> Settings:
    return Settings()
