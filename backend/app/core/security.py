from __future__ import annotations

import hashlib
import threading
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Any

import bcrypt
import jwt

from app.core.config import get_settings

# Dummy bcrypt hash used to mitigate user-enumeration timing attacks on login.
_DUMMY_HASH = bcrypt.hashpw(b"docai-timing-dummy-password", bcrypt.gensalt()).decode("utf-8")


def hash_password(password: str) -> str:
    pw_bytes = password.encode("utf-8")
    if len(pw_bytes) > 72:
        raise ValueError("Password must be at most 72 bytes.")
    return bcrypt.hashpw(pw_bytes, bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def dummy_verify(password: str) -> None:
    try:
        bcrypt.checkpw(password.encode("utf-8"), _DUMMY_HASH.encode("utf-8"))
    except Exception:
        pass


def password_fingerprint(hashed_password: str) -> str:
    """Short fingerprint bound to reset tokens so each reset token is single-use."""
    return hashlib.sha256(hashed_password.encode("utf-8")).hexdigest()[:16]


def create_access_token(user_id: int, token_version: int) -> str:
    s = get_settings()
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "tv": token_version,
        "iat": now,
        "exp": now + timedelta(minutes=s.access_token_expire_minutes),
    }
    return jwt.encode(payload, s.secret_key, algorithm=s.jwt_algorithm)


def decode_access_token(token: str) -> dict[str, Any]:
    s = get_settings()
    payload = jwt.decode(token, s.secret_key, algorithms=[s.jwt_algorithm])
    if "purpose" in payload:
        raise jwt.InvalidTokenError("Purpose tokens cannot be used as access tokens.")
    if "sub" not in payload or "tv" not in payload:
        raise jwt.InvalidTokenError("Token missing required claims.")
    return payload


def create_purpose_token(
    user_id: int,
    purpose: str,
    expires_delta: timedelta,
    extra: dict[str, Any] | None = None,
) -> str:
    s = get_settings()
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "purpose": purpose,
        "iat": now,
        "exp": now + expires_delta,
    }
    if extra:
        payload.update(extra)
    return jwt.encode(payload, s.secret_key, algorithm=s.jwt_algorithm)


def decode_purpose_token(token: str, expected_purpose: str) -> dict[str, Any]:
    s = get_settings()
    payload = jwt.decode(token, s.secret_key, algorithms=[s.jwt_algorithm])
    if payload.get("purpose") != expected_purpose:
        raise jwt.InvalidTokenError("Unexpected token purpose.")
    if "sub" not in payload:
        raise jwt.InvalidTokenError("Token missing subject claim.")
    return payload


class SlidingWindowLimiter:
    """In-memory per-key sliding-window rate limiter (single process)."""

    def __init__(self, max_events: int, window_seconds: int) -> None:
        self.max_events = max_events
        self.window_seconds = window_seconds
        self._events: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def _prune(self, dq: deque[float], now: float) -> None:
        cutoff = now - self.window_seconds
        while dq and dq[0] <= cutoff:
            dq.popleft()

    def allow(self, key: str) -> tuple[bool, int]:
        """Record an event if permitted. Returns (allowed, retry_after_seconds)."""
        now = time.monotonic()
        with self._lock:
            dq = self._events[key]
            self._prune(dq, now)
            if len(dq) >= self.max_events:
                retry_after = max(1, int(self.window_seconds - (now - dq[0])) + 1)
                return False, retry_after
            dq.append(now)
            return True, 0

    def reset(self, key: str | None = None) -> None:
        with self._lock:
            if key is None:
                self._events.clear()
            else:
                self._events.pop(key, None)


class LoginThrottle:
    """Tracks failed login attempts per email address."""

    def __init__(self, max_failures: int = 5, window_minutes: int = 15) -> None:
        self.max_failures = max_failures
        self.window_seconds = window_minutes * 60
        self._failures: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def _prune(self, dq: deque[float], now: float) -> None:
        cutoff = now - self.window_seconds
        while dq and dq[0] <= cutoff:
            dq.popleft()

    def is_locked(self, email: str) -> tuple[bool, int]:
        key = email.strip().lower()
        now = time.monotonic()
        with self._lock:
            dq = self._failures[key]
            self._prune(dq, now)
            if len(dq) >= self.max_failures:
                retry_after = max(1, int(self.window_seconds - (now - dq[0])) + 1)
                return True, retry_after
            return False, 0

    def record_failure(self, email: str) -> None:
        key = email.strip().lower()
        now = time.monotonic()
        with self._lock:
            dq = self._failures[key]
            self._prune(dq, now)
            dq.append(now)

    def clear(self, email: str | None = None) -> None:
        with self._lock:
            if email is None:
                self._failures.clear()
            else:
                self._failures.pop(email.strip().lower(), None)
