from __future__ import annotations

from collections.abc import Generator
from functools import lru_cache

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.security import LoginThrottle, SlidingWindowLimiter, decode_access_token
from app.models import Document, Quiz, User
from app.services.email import ConsoleEmailSender, EmailSender, SMTPEmailSender
from app.services.embeddings import Embedder, FastEmbedder, HashingEmbedder
from app.services.llm import GroqLLMClient, LLMClient
from app.services.storage import LocalStorage, Storage, SupabaseStorage

bearer_scheme = HTTPBearer(auto_error=False)

_settings = get_settings()
login_throttle = LoginThrottle(
    max_failures=_settings.login_max_failures,
    window_minutes=_settings.login_window_minutes,
)
reset_limiter = SlidingWindowLimiter(
    max_events=_settings.reset_rate_limit_per_hour,
    window_seconds=3600,
)
ai_limiter = SlidingWindowLimiter(
    max_events=_settings.ai_rate_limit_per_minute,
    window_seconds=60,
)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@lru_cache
def _default_embedder() -> Embedder:
    s = get_settings()
    if s.embedding_backend == "hashing":
        return HashingEmbedder(dim=s.embedding_dim)
    return FastEmbedder(model_name=s.embedding_model, batch_size=s.embedding_batch_size)


def get_embedder() -> Embedder:
    return _default_embedder()


@lru_cache
def _default_llm() -> LLMClient:
    s = get_settings()
    return GroqLLMClient(
        api_key=s.groq_api_key,
        base_url=s.groq_base_url,
        model=s.groq_model,
        timeout=s.groq_timeout_seconds,
    )


def get_llm() -> LLMClient:
    return _default_llm()


@lru_cache
def _default_storage() -> Storage:
    s = get_settings()
    if s.storage_backend == "supabase":
        return SupabaseStorage(
            url=s.supabase_url,
            service_role_key=s.supabase_service_role_key,
            bucket=s.supabase_bucket,
        )
    return LocalStorage(root_dir=s.local_storage_dir)


def get_storage() -> Storage:
    return _default_storage()


@lru_cache
def _default_email_sender() -> EmailSender:
    s = get_settings()
    if s.email_backend == "smtp" and s.smtp_host:
        return SMTPEmailSender(
            host=s.smtp_host,
            port=s.smtp_port,
            username=s.smtp_username,
            password=s.smtp_password,
            sender=s.smtp_from,
            use_tls=s.smtp_use_tls,
        )
    return ConsoleEmailSender()


def get_email_sender() -> EmailSender:
    return _default_email_sender()


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated.",
        )
    try:
        payload = decode_access_token(credentials.credentials)
        user_id = int(payload["sub"])
        token_version = int(payload["tv"])
    except (jwt.PyJWTError, ValueError, KeyError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated.",
        )

    user = db.get(User, user_id)
    if user is None or user.token_version != token_version:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated.",
        )
    return user


def require_verified_if_enabled(user: User = Depends(get_current_user)) -> User:
    if get_settings().email_verification_required and not user.email_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please verify your email address before continuing.",
        )
    return user


def enforce_ai_rate_limit(user: User = Depends(get_current_user)) -> User:
    allowed, retry_after = ai_limiter.allow(f"user:{user.id}")
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="You're sending AI requests too quickly. Please wait a moment.",
            headers={"Retry-After": str(retry_after)},
        )
    return user


def get_owned_document(doc_id: int, user: User, db: Session) -> Document:
    doc = (
        db.query(Document)
        .filter(Document.id == doc_id, Document.user_id == user.id)
        .first()
    )
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    return doc


def get_owned_quiz(quiz_id: int, user: User, db: Session) -> Quiz:
    quiz = (
        db.query(Quiz)
        .filter(Quiz.id == quiz_id, Quiz.user_id == user.id)
        .first()
    )
    if quiz is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found.")
    return quiz
