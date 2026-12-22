from __future__ import annotations

import uuid
from urllib.parse import quote

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Response, UploadFile, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.deps import (
    enforce_ai_rate_limit,
    get_current_user,
    get_db,
    get_embedder,
    get_llm,
    get_owned_document,
    get_storage,
    require_verified_if_enabled,
)
from app.models import ChatMessage, Chunk, Document, Question, Quiz, Summary, User
from app.schemas import (
    ChatAskIn,
    ChatAskOut,
    ChatMessageOut,
    CitationOut,
    DocumentOut,
    MessageOut,
    QuestionPublicOut,
    QuizCreateIn,
    QuizDetailOut,
    SummaryGenerateIn,
    SummaryOut,
    TechnicalTermOut,
)
from app.services.activity import log_event
from app.services.ai import answer_question, generate_quiz_questions, generate_summary
from app.services.embeddings import Embedder
from app.services.llm import LLMClient
from app.services.pdf import PDFError, extract_pages
from app.services.processing import process_document
from app.services.storage import Storage

router = APIRouter(prefix="/api/documents", tags=["documents"])


def _doc_to_out(db: Session, doc: Document) -> DocumentOut:
    chunk_count = db.query(func.count(Chunk.id)).filter(Chunk.document_id == doc.id).scalar() or 0
    summary_count = db.query(func.count(Summary.id)).filter(Summary.document_id == doc.id).scalar() or 0
    chat_count = (
        db.query(func.count(ChatMessage.id))
        .filter(ChatMessage.document_id == doc.id, ChatMessage.role == "user")
        .scalar()
        or 0
    )
    quiz_count = db.query(func.count(Quiz.id)).filter(Quiz.document_id == doc.id).scalar() or 0
    return DocumentOut(
        id=doc.id,
        filename=doc.filename,
        size_bytes=doc.size_bytes,
        page_count=doc.page_count,
        char_count=doc.char_count,
        status=doc.status,
        error=doc.error,
        created_at=doc.created_at,
        chunk_count=int(chunk_count),
        has_summary=int(summary_count) > 0,
        chat_count=int(chat_count),
        quiz_count=int(quiz_count),
    )


def _summary_to_out(s: Summary, filename: str = "") -> SummaryOut:
    return SummaryOut(
        id=s.id,
        document_id=s.document_id,
        document_filename=filename,
        executive_summary=s.executive_summary,
        detailed_summary=s.detailed_summary,
        key_points=list(s.key_points or []),
        topics=list(s.topics or []),
        technical_terms=[TechnicalTermOut(**t) for t in (s.technical_terms or [])],
        sections_summarised=s.sections_summarised,
        partial=s.partial,
        created_at=s.created_at,
    )


def _msg_to_out(m: ChatMessage) -> ChatMessageOut:
    sources = [CitationOut(**src) for src in (m.sources or [])]
    found: bool | None = None
    if m.role == "assistant":
        found = len(sources) > 0
    return ChatMessageOut(
        id=m.id,
        role=m.role,
        content=m.content,
        sources=sources,
        created_at=m.created_at,
        found=found,
    )


def _ensure_ready(doc: Document) -> None:
    if doc.status == "processing":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This document is still processing. Please wait until it is ready.",
        )
    if doc.status != "ready":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=doc.error or "Document processing failed. Please delete and re-upload.",
        )


def _sanitize_filename(name: str | None) -> str:
    base = (name or "document.pdf").replace("\\", "/").split("/")[-1].strip()
    base = "".join(ch for ch in base if ch >= " " and ch != "\x7f")
    return base[:255] or "document.pdf"


@router.post("", response_model=DocumentOut, status_code=status.HTTP_201_CREATED)
def upload_document(
    background: BackgroundTasks,
    file: UploadFile = File(...),
    user: User = Depends(require_verified_if_enabled),
    db: Session = Depends(get_db),
    storage: Storage = Depends(get_storage),
    embedder: Embedder = Depends(get_embedder),
):
    s = get_settings()
    filename = _sanitize_filename(file.filename)
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Only PDF files are supported.",
        )

    doc_count = db.query(func.count(Document.id)).filter(Document.user_id == user.id).scalar() or 0
    if doc_count >= s.max_docs_per_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Document limit reached ({s.max_docs_per_user} documents). Please delete a document to upload another.",
        )

    data = file.file.read(s.max_upload_bytes + 1)
    if not data:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The file is empty.")
    if len(data) > s.max_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File is larger than {s.max_upload_mb} MB.",
        )

    try:
        pages = extract_pages(data, max_pages=s.max_pdf_pages)
    except PDFError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))

    storage_path = f"{user.id}/{uuid.uuid4().hex}.pdf"
    storage.upload(storage_path, data, content_type="application/pdf")

    doc = Document(
        user_id=user.id,
        filename=filename,
        storage_path=storage_path,
        size_bytes=len(data),
        page_count=len(pages),
        char_count=0,
        status="processing",
    )
    try:
        db.add(doc)
        db.commit()
        db.refresh(doc)
    except Exception:
        db.rollback()
        try:
            storage.delete(storage_path)
        except Exception:
            pass
        raise

    log_event(
        db,
        user_id=user.id,
        event_type="upload",
        title=filename,
        detail=f"Uploaded · {len(pages)} pages",
        document_id=doc.id,
    )
    background.add_task(process_document, doc.id, pages, embedder, SessionLocal)
    return _doc_to_out(db, doc)


@router.get("", response_model=list[DocumentOut])
def list_documents(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    docs = (
        db.query(Document)
        .filter(Document.user_id == user.id)
        .order_by(Document.created_at.desc(), Document.id.desc())
        .all()
    )
    return [_doc_to_out(db, doc) for doc in docs]


@router.get("/{doc_id}", response_model=DocumentOut)
def get_document(
    doc_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = get_owned_document(doc_id, user, db)
    return _doc_to_out(db, doc)


@router.delete("/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(
    doc_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: Storage = Depends(get_storage),
):
    doc = get_owned_document(doc_id, user, db)
    filename = doc.filename
    # Delete stored file first so a storage error keeps the DB row for retry.
    storage.delete(doc.storage_path)
    db.delete(doc)
    db.commit()
    log_event(
        db,
        user_id=user.id,
        event_type="delete",
        title=filename,
        detail="Document deleted",
        document_id=None,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{doc_id}/file")
def stream_document_file(
    doc_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: Storage = Depends(get_storage),
):
    doc = get_owned_document(doc_id, user, db)
    data = storage.download(doc.storage_path)
    safe_ascii = doc.filename.encode("ascii", "ignore").decode("ascii").replace('"', "") or "document.pdf"
    encoded = quote(doc.filename)
    return Response(
        content=data,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f"inline; filename=\"{safe_ascii}\"; filename*=UTF-8''{encoded}",
            "Cache-Control": "private, max-age=300",
        },
    )


@router.get("/{doc_id}/summary", response_model=SummaryOut | None)
def get_latest_summary(
    doc_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = get_owned_document(doc_id, user, db)
    summary = (
        db.query(Summary)
        .filter(Summary.document_id == doc.id, Summary.user_id == user.id)
        .order_by(Summary.created_at.desc(), Summary.id.desc())
        .first()
    )
    if summary is None:
        return None
    return _summary_to_out(summary, doc.filename)


@router.post("/{doc_id}/summary", response_model=SummaryOut)
def create_summary(
    doc_id: int,
    body: SummaryGenerateIn = SummaryGenerateIn(),
    user: User = Depends(enforce_ai_rate_limit),
    db: Session = Depends(get_db),
    llm: LLMClient = Depends(get_llm),
):
    doc = get_owned_document(doc_id, user, db)
    _ensure_ready(doc)

    if not body.regenerate:
        existing = (
            db.query(Summary)
            .filter(Summary.document_id == doc.id, Summary.user_id == user.id)
            .order_by(Summary.created_at.desc(), Summary.id.desc())
            .first()
        )
        if existing is not None:
            return _summary_to_out(existing, doc.filename)

    data = generate_summary(db, doc=doc, user_id=user.id, llm=llm)
    summary = Summary(
        document_id=doc.id,
        user_id=user.id,
        executive_summary=data["executive_summary"],
        detailed_summary=data["detailed_summary"],
        key_points=data["key_points"],
        topics=data["topics"],
        technical_terms=data["technical_terms"],
        sections_summarised=data["sections_summarised"],
        partial=data["partial"],
    )
    db.add(summary)
    db.commit()
    db.refresh(summary)

    log_event(
        db,
        user_id=user.id,
        event_type="summary",
        title=doc.filename,
        detail="Summary generated · Regenerated" if body.regenerate else "Summary generated · Generated",
        document_id=doc.id,
    )
    return _summary_to_out(summary, doc.filename)


@router.get("/{doc_id}/summaries", response_model=list[SummaryOut])
def list_document_summaries(
    doc_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = get_owned_document(doc_id, user, db)
    rows = (
        db.query(Summary)
        .filter(Summary.document_id == doc.id, Summary.user_id == user.id)
        .order_by(Summary.created_at.desc(), Summary.id.desc())
        .all()
    )
    return [_summary_to_out(s, doc.filename) for s in rows]


@router.get("/{doc_id}/chat", response_model=list[ChatMessageOut])
def get_chat_history(
    doc_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = get_owned_document(doc_id, user, db)
    rows = (
        db.query(ChatMessage)
        .filter(ChatMessage.document_id == doc.id, ChatMessage.user_id == user.id)
        .order_by(ChatMessage.id.asc())
        .all()
    )
    return [_msg_to_out(m) for m in rows]


@router.post("/{doc_id}/chat", response_model=ChatAskOut)
def ask_document_chat(
    doc_id: int,
    body: ChatAskIn,
    user: User = Depends(enforce_ai_rate_limit),
    db: Session = Depends(get_db),
    embedder: Embedder = Depends(get_embedder),
    llm: LLMClient = Depends(get_llm),
):
    doc = get_owned_document(doc_id, user, db)
    _ensure_ready(doc)

    found, answer, sources = answer_question(
        db,
        doc=doc,
        user_id=user.id,
        question=body.question,
        embedder=embedder,
        llm=llm,
    )

    user_msg = ChatMessage(
        document_id=doc.id,
        user_id=user.id,
        role="user",
        content=body.question,
        sources=[],
    )
    asst_msg = ChatMessage(
        document_id=doc.id,
        user_id=user.id,
        role="assistant",
        content=answer,
        sources=sources,
    )
    db.add(user_msg)
    db.add(asst_msg)
    db.commit()
    db.refresh(user_msg)
    db.refresh(asst_msg)

    log_event(
        db,
        user_id=user.id,
        event_type="chat_question",
        title=body.question[:120],
        detail=f"Asked a question · {doc.filename}",
        document_id=doc.id,
    )

    asst_out = _msg_to_out(asst_msg)
    asst_out.found = found
    return ChatAskOut(
        user_message=_msg_to_out(user_msg),
        assistant_message=asst_out,
        found=found,
    )


@router.delete("/{doc_id}/chat", status_code=status.HTTP_204_NO_CONTENT)
def clear_chat_history(
    doc_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = get_owned_document(doc_id, user, db)
    db.query(ChatMessage).filter(ChatMessage.document_id == doc.id, ChatMessage.user_id == user.id).delete()
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{doc_id}/quizzes", response_model=QuizDetailOut, status_code=status.HTTP_201_CREATED)
def create_quiz(
    doc_id: int,
    body: QuizCreateIn,
    user: User = Depends(enforce_ai_rate_limit),
    db: Session = Depends(get_db),
    llm: LLMClient = Depends(get_llm),
):
    doc = get_owned_document(doc_id, user, db)
    _ensure_ready(doc)

    generated = generate_quiz_questions(
        db,
        doc=doc,
        user_id=user.id,
        num_questions=body.num_questions,
        difficulty=body.difficulty,
        llm=llm,
    )

    title = (body.title or "").strip() or doc.filename
    quiz = Quiz(
        document_id=doc.id,
        user_id=user.id,
        title=title,
        difficulty=body.difficulty,
    )
    db.add(quiz)
    db.flush()

    q_rows: list[Question] = []
    for pos, gq in enumerate(generated, start=1):
        row = Question(
            quiz_id=quiz.id,
            position=pos,
            text=gq.text,
            options=gq.options,
            correct_index=gq.correct_index,
            explanation=gq.explanation,
        )
        db.add(row)
        q_rows.append(row)

    db.commit()
    db.refresh(quiz)
    for row in q_rows:
        db.refresh(row)

    log_event(
        db,
        user_id=user.id,
        event_type="quiz_generated",
        title=f"Quiz: {doc.filename}",
        detail=f"Quiz generated · {len(q_rows)} {body.difficulty} questions",
        document_id=doc.id,
        quiz_id=quiz.id,
    )
    return QuizDetailOut(
        id=quiz.id,
        document_id=quiz.document_id,
        document_filename=doc.filename,
        title=quiz.title,
        difficulty=quiz.difficulty,
        created_at=quiz.created_at,
        questions=[QuestionPublicOut.model_validate(r) for r in q_rows],
    )
