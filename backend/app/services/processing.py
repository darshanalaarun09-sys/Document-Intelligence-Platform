from __future__ import annotations

import logging
from collections.abc import Callable

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.models import Chunk, Document
from app.services.chunking import chunk_pages
from app.services.embeddings import Embedder

logger = logging.getLogger("docai.processing")


def process_document(
    document_id: int,
    pages: list[str],
    embedder: Embedder,
    session_factory: Callable[[], Session] = SessionLocal,
) -> None:
    """Background task: chunk pages, embed chunks, persist vectors, mark ready."""
    settings = get_settings()
    db = session_factory()
    try:
        doc = db.get(Document, document_id)
        if doc is None:
            return

        text_chunks = chunk_pages(
            pages,
            chunk_size=settings.chunk_size,
            overlap=settings.chunk_overlap,
        )
        if not text_chunks:
            doc.status = "failed"
            doc.error = "No readable text could be extracted. Please delete and upload another PDF."
            db.commit()
            return

        vectors = embedder.embed_documents([c.content for c in text_chunks])

        # Re-check in case the document was deleted while embedding.
        db.expire_all()
        doc = db.get(Document, document_id)
        if doc is None:
            return

        # Replace any partial rows atomically.
        db.query(Chunk).filter(Chunk.document_id == document_id).delete()
        chunk_rows = [
            Chunk(
                document_id=doc.id,
                user_id=doc.user_id,
                chunk_index=c.chunk_index,
                page_start=c.page_start,
                page_end=c.page_end,
                content=c.content,
                embedding=vec,
            )
            for c, vec in zip(text_chunks, vectors)
        ]
        db.bulk_save_objects(chunk_rows)
        doc.char_count = sum(len(p) for p in pages)
        doc.status = "ready"
        doc.error = None
        db.commit()
    except Exception:
        logger.exception("Failed to process document %s", document_id)
        try:
            db.rollback()
            doc = db.get(Document, document_id)
            if doc is not None:
                doc.status = "failed"
                doc.error = "Document indexing failed. Please delete this file and try again."
                db.commit()
        except Exception:
            logger.exception("Failed to mark document %s as failed", document_id)
    finally:
        db.close()
