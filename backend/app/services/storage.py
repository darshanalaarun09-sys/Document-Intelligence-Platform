from __future__ import annotations

from pathlib import Path
from typing import Protocol
from urllib.parse import quote

import httpx


class StorageError(RuntimeError):
    """Raised when reading, writing, or deleting a stored file fails."""


class Storage(Protocol):
    def upload(self, path: str, data: bytes, content_type: str = "application/pdf") -> None: ...

    def download(self, path: str) -> bytes: ...

    def delete(self, path: str) -> None: ...


class LocalStorage:
    """Stores files on local disk with strict path-traversal protection."""

    def __init__(self, root_dir: str = "./storage") -> None:
        self.root = Path(root_dir).resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def _resolve_safe(self, path: str) -> Path:
        if not path or path.startswith("/") or path.startswith("\\") or ".." in Path(path).parts:
            raise StorageError("Invalid storage path.")
        candidate = (self.root / path).resolve()
        try:
            candidate.relative_to(self.root)
        except ValueError:
            raise StorageError("Invalid storage path.")
        return candidate

    def upload(self, path: str, data: bytes, content_type: str = "application/pdf") -> None:
        target = self._resolve_safe(path)
        target.parent.mkdir(parents=True, exist_ok=True)
        try:
            target.write_bytes(data)
        except OSError as exc:
            raise StorageError("File storage is unavailable. Please try again.") from exc

    def download(self, path: str) -> bytes:
        target = self._resolve_safe(path)
        if not target.is_file():
            raise StorageError("Stored file could not be found.")
        try:
            return target.read_bytes()
        except OSError as exc:
            raise StorageError("File storage is unavailable. Please try again.") from exc

    def delete(self, path: str) -> None:
        target = self._resolve_safe(path)
        try:
            target.unlink(missing_ok=True)
        except OSError as exc:
            raise StorageError("File storage is unavailable. Please try again.") from exc


class SupabaseStorage:
    """Private bucket client using the Supabase Storage REST API."""

    def __init__(
        self,
        url: str,
        service_role_key: str,
        bucket: str = "documents",
        timeout: float = 30.0,
    ) -> None:
        self.url = url.rstrip("/")
        self.service_role_key = service_role_key
        self.bucket = bucket
        self.timeout = timeout

    def _headers(self, extra: dict[str, str] | None = None) -> dict[str, str]:
        headers = {
            "Authorization": f"Bearer {self.service_role_key}",
            "apikey": self.service_role_key,
        }
        if extra:
            headers.update(extra)
        return headers

    def _object_url(self, path: str, authenticated: bool = False) -> str:
        encoded = quote(path.lstrip("/"), safe="/")
        prefix = "object/authenticated" if authenticated else "object"
        return f"{self.url}/storage/v1/{prefix}/{self.bucket}/{encoded}"

    def upload(self, path: str, data: bytes, content_type: str = "application/pdf") -> None:
        try:
            res = httpx.post(
                self._object_url(path),
                content=data,
                headers=self._headers({"Content-Type": content_type, "x-upsert": "true"}),
                timeout=self.timeout,
            )
        except httpx.HTTPError as exc:
            raise StorageError("File storage is unavailable. Please try again.") from exc
        if res.status_code >= 400:
            raise StorageError("File storage is unavailable. Please try again.")

    def download(self, path: str) -> bytes:
        try:
            res = httpx.get(
                self._object_url(path, authenticated=True),
                headers=self._headers(),
                timeout=self.timeout,
            )
        except httpx.HTTPError as exc:
            raise StorageError("File storage is unavailable. Please try again.") from exc
        if res.status_code >= 400:
            raise StorageError("File storage is unavailable. Please try again.")
        return res.content

    def delete(self, path: str) -> None:
        try:
            res = httpx.delete(
                self._object_url(path),
                headers=self._headers(),
                timeout=self.timeout,
            )
        except httpx.HTTPError as exc:
            raise StorageError("File storage is unavailable. Please try again.") from exc
        # Deleting a missing object is treated as success.
        if res.status_code in (200, 204, 404):
            return
        if res.status_code == 400 and "not found" in res.text.lower():
            return
        if res.status_code >= 400:
            raise StorageError("File storage is unavailable. Please try again.")
