from __future__ import annotations

import re
from dataclasses import dataclass

_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+")


@dataclass(frozen=True)
class TextChunk:
    chunk_index: int
    page_start: int
    page_end: int
    content: str


def _split_long_unit(text: str, max_len: int) -> list[str]:
    """Split a single long string at word boundaries so every piece <= max_len."""
    if len(text) <= max_len:
        return [text]
    words = text.split()
    pieces: list[str] = []
    buf: list[str] = []
    buf_len = 0
    for word in words:
        if len(word) > max_len:
            if buf:
                pieces.append(" ".join(buf))
                buf = []
                buf_len = 0
            for i in range(0, len(word), max_len):
                pieces.append(word[i : i + max_len])
            continue
        added = len(word) if not buf else len(word) + 1
        if buf and buf_len + added > max_len:
            pieces.append(" ".join(buf))
            buf = [word]
            buf_len = len(word)
        else:
            buf.append(word)
            buf_len += added
    if buf:
        pieces.append(" ".join(buf))
    return pieces


def _page_to_units(page_text: str, chunk_size: int) -> list[str]:
    units: list[str] = []
    paragraphs = [p.strip() for p in re.split(r"\n{2,}", page_text) if p.strip()]
    for para in paragraphs:
        collapsed = re.sub(r"\s+", " ", para).strip()
        for sent in _SENTENCE_SPLIT_RE.split(collapsed):
            sent = sent.strip()
            if not sent:
                continue
            units.extend(_split_long_unit(sent, chunk_size))
    return units


def chunk_pages(
    pages: list[str],
    chunk_size: int = 1000,
    overlap: int = 150,
) -> list[TextChunk]:
    """Sentence-aware and page-aware chunking with trailing overlap."""
    if chunk_size <= 0:
        raise ValueError("chunk_size must be positive.")
    if overlap < 0 or overlap >= chunk_size:
        raise ValueError("overlap must be >= 0 and smaller than chunk_size.")

    segments: list[tuple[int, str]] = []
    for page_idx, page_text in enumerate(pages, start=1):
        if not page_text or not page_text.strip():
            continue
        for unit in _page_to_units(page_text, chunk_size):
            segments.append((page_idx, unit))

    if not segments:
        return []

    chunks: list[TextChunk] = []
    current: list[tuple[int, str]] = []
    length = 0

    def emit(items: list[tuple[int, str]]) -> None:
        text = " ".join(s for _, s in items).strip()
        if not text:
            return
        chunks.append(
            TextChunk(
                chunk_index=len(chunks),
                page_start=min(p for p, _ in items),
                page_end=max(p for p, _ in items),
                content=text,
            )
        )

    for page_num, seg_text in segments:
        add_len = len(seg_text) if not current else len(seg_text) + 1
        if current and length + add_len > chunk_size:
            emit(current)
            # Carry trailing segments up to `overlap` chars into the next chunk
            carried: list[tuple[int, str]] = []
            carried_len = 0
            for prev_seg in reversed(current):
                seg_add = len(prev_seg[1]) if not carried else len(prev_seg[1]) + 1
                if carried_len + seg_add > overlap:
                    break
                carried.insert(0, prev_seg)
                carried_len += seg_add
            current = carried
            length = carried_len

        add_len = len(seg_text) if not current else len(seg_text) + 1
        current.append((page_num, seg_text))
        length += add_len

    if current:
        # Avoid emitting a trailing chunk that is identical to the previous overlap-only carry
        candidate = " ".join(s for _, s in current).strip()
        if not chunks or candidate != chunks[-1].content:
            emit(current)

    return chunks
