from __future__ import annotations

import pytest

from app.core.config import Settings
from app.services.chunking import chunk_pages
from app.services.llm import (
    GroqLLMClient,
    LLMNotConfiguredError,
    LLMUpstreamError,
    parse_json_object,
)
from app.services.storage import LocalStorage, StorageError


def test_chunks_overlap_and_cover_all_text():
    pages = [
        "First sentence on page one. Second sentence on page one. Third sentence is a little bit longer.",
        "Fourth sentence sits on page two. Fifth sentence finishes the example cleanly.",
    ]
    chunks = chunk_pages(pages, chunk_size=80, overlap=25)
    assert len(chunks) >= 2
    assert chunks[0].page_start == 1
    assert chunks[-1].page_end == 2
    combined = " ".join(c.content for c in chunks)
    assert "First sentence" in combined
    assert "Fifth sentence" in combined


def test_chunk_invalid_parameters_rejected():
    with pytest.raises(ValueError):
        chunk_pages(["hello"], chunk_size=100, overlap=100)


def test_parse_json_object_tolerant():
    raw = 'Sure! Here is the JSON:\n```json\n{"found": true, "answer": "ok", "sources": [1]}\n```'
    assert parse_json_object(raw) == {"found": True, "answer": "ok", "sources": [1]}
    with pytest.raises(LLMUpstreamError):
        parse_json_object("no json here")


def test_groq_client_missing_key():
    client = GroqLLMClient(api_key="")
    with pytest.raises(LLMNotConfiguredError):
        client.chat_json(system="s", user="u")


def test_local_storage_blocks_path_traversal(tmp_path):
    st = LocalStorage(str(tmp_path / "root"))
    with pytest.raises(StorageError):
        st.upload("../escape.pdf", b"%PDF-1.4")
    with pytest.raises(StorageError):
        st.download("../../etc/passwd")


def test_production_config_refuses_unsafe_settings():
    bad = Settings(
        environment="production",
        secret_key="short",
        database_url="postgresql://localhost/db",
        groq_api_key="",
        embedding_backend="hashing",
    )
    with pytest.raises(RuntimeError):
        bad.validate_production()


def test_health_endpoint(test_env):
    res = test_env["client"].get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "database": "ok"}


def test_security_headers_present(test_env):
    res = test_env["client"].get("/health")
    assert res.headers.get("x-content-type-options") == "nosniff"
    assert res.headers.get("x-frame-options") == "DENY"
    assert res.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
