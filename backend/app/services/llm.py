from __future__ import annotations

import json
import re
import time
from typing import Any, Protocol

import httpx

_CODE_FENCE_RE = re.compile(r"```(?:json)?\s*(.*?)\s*```", re.DOTALL | re.IGNORECASE)


class LLMError(RuntimeError):
    """Base exception for upstream AI failures."""


class LLMNotConfiguredError(LLMError):
    """Raised when the AI service API key is missing."""


class LLMRateLimitError(LLMError):
    """Raised when the AI service rate limit is exhausted."""

    def __init__(self, message: str, retry_after: int = 10) -> None:
        super().__init__(message)
        self.retry_after = retry_after


class LLMUpstreamError(LLMError):
    """Raised when the AI service is unreachable or returns an invalid response."""


class LLMClient(Protocol):
    def chat_json(
        self,
        *,
        system: str,
        user: str,
        temperature: float = 0.2,
        max_tokens: int = 900,
    ) -> dict[str, Any]: ...


def parse_json_object(raw: str) -> dict[str, Any]:
    """Tolerantly extract and parse a single JSON object from an LLM response."""
    if not raw or not raw.strip():
        raise LLMUpstreamError("The AI service returned an empty response.")

    text = raw.strip()
    candidates = [text]

    fence_match = _CODE_FENCE_RE.search(text)
    if fence_match:
        candidates.insert(0, fence_match.group(1).strip())

    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end > start:
        candidates.append(text[start : end + 1])

    for cand in candidates:
        try:
            parsed = json.loads(cand)
        except json.JSONDecodeError:
            continue
        if isinstance(parsed, dict):
            return parsed

    raise LLMUpstreamError("The AI service returned malformed JSON.")


def _parse_retry_after(header_value: str | None, default: float) -> float:
    if not header_value:
        return default
    try:
        val = float(header_value.strip())
    except ValueError:
        return default
    return max(0.0, min(val, 20.0))


class GroqLLMClient:
    """OpenAI-compatible HTTP client for Groq chat completions."""

    def __init__(
        self,
        api_key: str,
        base_url: str = "https://api.groq.com/openai/v1",
        model: str = "llama-3.3-70b-versatile",
        timeout: float = 45.0,
        max_retries: int = 3,
        sleep_fn=time.sleep,
    ) -> None:
        self.api_key = (api_key or "").strip()
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.timeout = timeout
        self.max_retries = max_retries
        self._sleep = sleep_fn

    def chat_json(
        self,
        *,
        system: str,
        user: str,
        temperature: float = 0.2,
        max_tokens: int = 900,
    ) -> dict[str, Any]:
        if not self.api_key:
            raise LLMNotConfiguredError("The AI service is not configured.")

        url = f"{self.base_url}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self.model,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
        }

        last_exc: LLMError | None = None
        for attempt in range(self.max_retries + 1):
            try:
                res = httpx.post(url, json=payload, headers=headers, timeout=self.timeout)
            except httpx.HTTPError:
                last_exc = LLMUpstreamError("The AI service could not be reached. Please try again.")
                if attempt < self.max_retries:
                    self._sleep(min(2.0**attempt, 8.0))
                    continue
                raise last_exc

            if res.status_code in (401, 403):
                # Never retry auth failures and never leak the API key.
                raise LLMUpstreamError("The AI service rejected authentication.")

            if res.status_code == 429:
                wait = _parse_retry_after(res.headers.get("Retry-After"), min(2.0**attempt, 10.0))
                last_exc = LLMRateLimitError(
                    "The AI service is rate-limited right now. Please try again shortly.",
                    retry_after=max(1, int(round(wait))),
                )
                if attempt < self.max_retries:
                    self._sleep(wait)
                    continue
                raise last_exc

            if res.status_code >= 500:
                last_exc = LLMUpstreamError("The AI service is temporarily unavailable. Please try again.")
                if attempt < self.max_retries:
                    self._sleep(min(2.0**attempt, 8.0))
                    continue
                raise last_exc

            if res.status_code >= 400:
                raise LLMUpstreamError("The AI service could not process this request.")

            try:
                data = res.json()
                content = data["choices"][0]["message"]["content"]
            except (ValueError, KeyError, IndexError, TypeError):
                raise LLMUpstreamError("The AI service returned an unexpected response format.")

            return parse_json_object(str(content))

        raise last_exc or LLMUpstreamError("The AI service is unavailable.")
