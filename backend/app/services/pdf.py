from __future__ import annotations

import io
import re

from pypdf import PdfReader
from pypdf.errors import PdfReadError

_SPACES_RE = re.compile(r"[ \t\r\f\v]+")
_MULTI_NL_RE = re.compile(r"\n{3,}")


class PDFError(ValueError):
    """Raised when an uploaded PDF cannot be validated or extracted."""


def clean_page_text(text: str) -> str:
    if not text:
        return ""
    cleaned = text.replace("\x00", "")
    # Normalize line endings first
    cleaned = cleaned.replace("\r\n", "\n").replace("\r", "\n")
    # Collapse horizontal whitespace on each line
    lines = [_SPACES_RE.sub(" ", line).strip() for line in cleaned.split("\n")]
    cleaned = "\n".join(lines)
    # Collapse 3+ consecutive newlines to a single blank line (paragraph break)
    cleaned = _MULTI_NL_RE.sub("\n\n", cleaned)
    return cleaned.strip()


def extract_pages(data: bytes, max_pages: int = 300) -> list[str]:
    """Validate PDF bytes and extract cleaned text per page."""
    if not data:
        raise PDFError("The file is empty.")
    if not data.startswith(b"%PDF-"):
        raise PDFError("The uploaded file is not a valid PDF.")

    try:
        reader = PdfReader(io.BytesIO(data))
    except (PdfReadError, RecursionError, ValueError, OSError):
        raise PDFError("The PDF could not be read; it may be corrupted.")

    if reader.is_encrypted:
        raise PDFError("Password-protected PDFs are not supported.")

    try:
        num_pages = len(reader.pages)
    except Exception:
        raise PDFError("The PDF could not be read; it may be corrupted.")

    if num_pages == 0:
        raise PDFError("The PDF contains no pages.")
    if num_pages > max_pages:
        raise PDFError(f"The PDF exceeds the maximum allowed limit of {max_pages} pages.")

    pages: list[str] = []
    for page in reader.pages:
        try:
            raw = page.extract_text() or ""
        except Exception:
            raise PDFError("The PDF could not be read; it may be corrupted.")
        pages.append(clean_page_text(raw))

    if not any(p for p in pages):
        raise PDFError(
            "No extractable text was found. Scanned or image-only PDFs are not supported because OCR is not enabled."
        )

    return pages
