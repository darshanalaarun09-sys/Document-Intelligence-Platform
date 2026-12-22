from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_WEAK_SECRETS = {
    "",
    "secret",
    "changeme",
    "change-me",
    "dev-secret",
    "dev-secret-change-me-in-production-min-32-chars",
}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    environment: Literal["development", "test", "production"] = "development"
    app_name: str = "DocAI - Document Intelligence Platform"
    frontend_url: str = "http://localhost:5173"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Database
    database_url: str = "postgresql+psycopg://docai:docai@localhost:5432/docai"

    # Security
    secret_key: str = "dev-secret-change-me-in-production-min-32-chars"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 1440  # 24h
    email_verification_required: bool = False
    verify_token_expire_hours: int = 24
    reset_token_expire_minutes: int = 30

    # Rate limits & lockout
    login_max_failures: int = 5
    login_window_minutes: int = 15
    reset_rate_limit_per_hour: int = 3
    ai_rate_limit_per_minute: int = 12

    # Upload & quotas
    max_upload_mb: int = 10
    max_pdf_pages: int = 300
    max_docs_per_user: int = 25

    # Chunking & retrieval
    chunk_size: int = 1000
    chunk_overlap: int = 150
    retrieval_top_k: int = 5

    # Embeddings
    embedding_backend: Literal["fastembed", "hashing"] = "fastembed"
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    embedding_dim: int = 384
    embedding_batch_size: int = 16

    # LLM (Groq)
    groq_api_key: str = ""
    groq_base_url: str = "https://api.groq.com/openai/v1"
    groq_model: str = "llama-3.3-70b-versatile"
    groq_timeout_seconds: float = 45.0

    # Summary & Quiz constants
    summary_single_pass_chars: int = 16000
    summary_section_chars: int = 9000
    summary_max_sections: int = 6
    quiz_context_chars: int = 9000
    chat_history_messages: int = 6
    chat_max_tokens: int = 900

    # Storage
    storage_backend: Literal["local", "supabase"] = "local"
    local_storage_dir: str = "./storage"
    supabase_url: str = ""
    supabase_service_role_key: str = ""
    supabase_bucket: str = "documents"

    # Email
    email_backend: Literal["console", "smtp"] = "console"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from: str = "noreply@docai.local"
    smtp_use_tls: bool = True

    @field_validator("chunk_overlap")
    @classmethod
    def _validate_overlap(cls, v: int, info) -> int:
        chunk_size = info.data.get("chunk_size", 1000)
        if v < 0 or v >= chunk_size:
            raise ValueError("CHUNK_OVERLAP must be >= 0 and smaller than CHUNK_SIZE.")
        return v

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def cors_origin_list(self) -> list[str]:
        origins = [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]
        if self.frontend_url:
            fu = self.frontend_url.strip().rstrip("/")
            if fu not in origins:
                origins.append(fu)
        return origins

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def email_configured(self) -> bool:
        return self.email_backend == "smtp" and bool(self.smtp_host)

    @property
    def ai_configured(self) -> bool:
        return bool(self.groq_api_key.strip())

    def validate_production(self) -> None:
        """Fail fast on unsafe production configuration."""
        if not self.is_production:
            return
        errors: list[str] = []
        if len(self.secret_key) < 32 or self.secret_key.lower() in _WEAK_SECRETS:
            errors.append("SECRET_KEY must be a strong secret of at least 32 characters in production.")
        db_lower = self.database_url.lower()
        if "localhost" in db_lower or "127.0.0.1" in db_lower:
            errors.append("DATABASE_URL must not point to localhost in production.")
        if not self.groq_api_key.strip():
            errors.append("GROQ_API_KEY is required in production.")
        if self.embedding_backend == "hashing":
            errors.append("EMBEDDING_BACKEND='hashing' is test-only and forbidden in production.")
        if self.storage_backend == "supabase" and (
            not self.supabase_url.strip() or not self.supabase_service_role_key.strip()
        ):
            errors.append("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required when STORAGE_BACKEND=supabase.")
        if errors:
            raise RuntimeError("Invalid production configuration: " + " ".join(errors))


@lru_cache
def get_settings() -> Settings:
    return Settings()
