from __future__ import annotations

import io
import os
import re
from typing import Any

# Configure test defaults before importing app modules.
os.environ.setdefault("ENVIRONMENT", "test")
os.environ.setdefault("EMBEDDING_BACKEND", "hashing")
os.environ.setdefault("STORAGE_BACKEND", "local")
os.environ.setdefault("EMAIL_BACKEND", "console")
os.environ.setdefault("SECRET_KEY", "test-secret-key-with-at-least-thirty-two-bytes")

import pytest
from fastapi.testclient import TestClient
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import get_settings
from app.core.database import Base
from app.deps import (
    ai_limiter,
    get_db,
    get_email_sender,
    get_embedder,
    get_llm,
    get_storage,
    login_throttle,
    reset_limiter,
)
from app.main import create_app
import app.api.documents as documents_api
from app.services.embeddings import HashingEmbedder
from app.services.storage import LocalStorage


class FakeEmailSender:
    def __init__(self) -> None:
        self.sent: list[dict[str, str]] = []

    def send(self, to_email: str, subject: str, body: str) -> None:
        self.sent.append({"to": to_email, "subject": subject, "body": body})

    def last_token(self) -> str:
        assert self.sent, "No email was sent"
        match = re.search(r"token=([^\s]+)", self.sent[-1]["body"])
        assert match, f"No token found in email body: {self.sent[-1]['body']}"
        return match.group(1)


class FakeLLMClient:
    def __init__(self) -> None:
        self.calls: list[dict[str, Any]] = []
        self.next_responses: list[dict[str, Any]] = []
        self.handler = None

    def queue(self, response: dict[str, Any]) -> None:
        self.next_responses.append(response)

    def chat_json(
        self,
        *,
        system: str,
        user: str,
        temperature: float = 0.2,
        max_tokens: int = 900,
    ) -> dict[str, Any]:
        self.calls.append(
            {"system": system, "user": user, "temperature": temperature, "max_tokens": max_tokens}
        )
        if self.next_responses:
            return self.next_responses.pop(0)
        if self.handler is not None:
            return self.handler(system, user)

        # Default grounded responses
        if '"found"' in system:
            return {
                "found": True,
                "answer": "Based on excerpt 1, the document describes retrieval-augmented generation.",
                "sources": [1],
            }
        if '"summary"' in system and "executive_summary" not in system:
            return {"summary": "This section explains core concepts and methods."}
        if "executive_summary" in system:
            return {
                "executive_summary": "A concise executive summary covering the document's main goals and architecture.",
                "detailed_summary": "A detailed summary explaining PDF extraction, chunking, vector embeddings, cosine similarity retrieval, grounded chat citations, summaries, and quiz generation in depth.",
                "key_points": ["PDF extraction", "Chunking with overlap", "pgvector retrieval", "Grounded citations", "MCQ quizzes"],
                "topics": ["RAG", "Embeddings", "Vector Search", "Security"],
                "technical_terms": [
                    {"term": "RAG", "definition": "Combines retrieval of external context with LLM generation."},
                    {"term": "pgvector", "definition": "PostgreSQL extension for storing and querying vector embeddings."},
                    {"term": "FastEmbed", "definition": "Lightweight CPU ONNX embedding inference library."},
                ],
            }
        return {
            "questions": [
                {
                    "text": "What embedding model is used in the platform?",
                    "options": ["BAAI/bge-small-en-v1.5", "Word2Vec", "TF-IDF", "Glove-50"],
                    "correct_index": 0,
                    "explanation": "The system uses FastEmbed with BAAI/bge-small-en-v1.5.",
                },
                {
                    "text": "How many chunks are retrieved per question?",
                    "options": ["1", "3", "5", "20"],
                    "correct_index": 2,
                    "explanation": "The top 5 chunks by cosine distance are retrieved.",
                },
                {
                    "text": "Which library extracts text from PDFs?",
                    "options": ["pypdf", "Pillow", "OpenCV", "NumPy"],
                    "correct_index": 0,
                    "explanation": "pypdf extracts page-by-page text from digital PDFs.",
                },
            ]
        }


def make_pdf_bytes(pages: list[str]) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    for page_text in pages:
        y = 750
        for line in page_text.splitlines():
            c.drawString(50, y, line)
            y -= 16
            if y < 50:
                c.showPage()
                y = 750
        c.showPage()
    c.save()
    return buf.getvalue()


def make_blank_pdf_bytes() -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    c.showPage()
    c.save()
    return buf.getvalue()


@pytest.fixture()
def test_env(tmp_path, monkeypatch):
    test_db_url = os.environ.get("TEST_DATABASE_URL", "")
    if test_db_url:
        engine = create_engine(test_db_url, pool_pre_ping=True, future=True)
        Base.metadata.drop_all(bind=engine)
        Base.metadata.create_all(bind=engine)
    else:
        engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
            future=True,
        )

        @event.listens_for(engine, "connect")
        def _fk_pragma(dbapi_conn, _record):
            cursor = dbapi_conn.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

        Base.metadata.create_all(bind=engine)

    TestingSession = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)
    storage = LocalStorage(str(tmp_path / "storage"))
    embedder = HashingEmbedder(dim=384)
    llm = FakeLLMClient()
    email_sender = FakeEmailSender()

    login_throttle.clear()
    reset_limiter.reset()
    ai_limiter.reset()

    monkeypatch.setattr(documents_api, "SessionLocal", TestingSession)

    app = create_app()

    def _override_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_storage] = lambda: storage
    app.dependency_overrides[get_embedder] = lambda: embedder
    app.dependency_overrides[get_llm] = lambda: llm
    app.dependency_overrides[get_email_sender] = lambda: email_sender

    with TestClient(app) as client:
        yield {
            "client": client,
            "Session": TestingSession,
            "storage": storage,
            "embedder": embedder,
            "llm": llm,
            "email": email_sender,
            "settings": get_settings(),
        }

    engine.dispose()


def auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def register_user(client: TestClient, name="Alice Test", email="alice@example.com", password="Password123") -> dict[str, Any]:
    res = client.post("/api/auth/register", json={"full_name": name, "email": email, "password": password})
    assert res.status_code == 201, res.text
    return res.json()
