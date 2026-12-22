from __future__ import annotations

import math

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.deps import get_current_user, get_db
from app.models import ActivityEvent, ChatMessage, Document, Quiz, QuizAttempt, Summary, User
from app.schemas import (
    ActivityEventOut,
    ActivityPageOut,
    DashboardOut,
    RecentScoreOut,
    SummaryOut,
    TechnicalTermOut,
)

router = APIRouter(prefix="/api", tags=["dashboard"])

_FILTER_TYPE_MAP = {
    "uploads": ["upload", "delete"],
    "chat": ["chat_question"],
    "summaries": ["summary"],
    "quizzes_generated": ["quiz_generated"],
    "quizzes_completed": ["quiz_completed"],
    "sign_ins": ["sign_in", "sign_out", "password_change", "profile_update"],
}


def _pct(score: int, total: int) -> int:
    return int(round((score / total) * 100)) if total > 0 else 0


@router.get("/dashboard", response_model=DashboardOut)
def get_dashboard(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    documents_count = db.query(func.count(Document.id)).filter(Document.user_id == user.id).scalar() or 0
    ready_documents_count = (
        db.query(func.count(Document.id))
        .filter(Document.user_id == user.id, Document.status == "ready")
        .scalar()
        or 0
    )
    summaries_count = db.query(func.count(Summary.id)).filter(Summary.user_id == user.id).scalar() or 0
    conversations_count = (
        db.query(func.count(func.distinct(ChatMessage.document_id)))
        .filter(ChatMessage.user_id == user.id)
        .scalar()
        or 0
    )
    questions_asked_count = (
        db.query(func.count(ChatMessage.id))
        .filter(ChatMessage.user_id == user.id, ChatMessage.role == "user")
        .scalar()
        or 0
    )
    quizzes_count = db.query(func.count(Quiz.id)).filter(Quiz.user_id == user.id).scalar() or 0

    attempts = (
        db.query(QuizAttempt)
        .options(joinedload(QuizAttempt.quiz).joinedload(Quiz.document))
        .filter(QuizAttempt.user_id == user.id)
        .order_by(QuizAttempt.created_at.desc(), QuizAttempt.id.desc())
        .all()
    )
    percentages = [_pct(a.score, a.total) for a in attempts]
    average_score = int(round(sum(percentages) / len(percentages))) if percentages else None
    best_score = max(percentages) if percentages else None

    recent_scores = [
        RecentScoreOut(
            attempt_id=a.id,
            quiz_title=a.quiz.document.filename if a.quiz and a.quiz.document else (a.quiz.title if a.quiz else "Quiz"),
            percentage=_pct(a.score, a.total),
            score=a.score,
            total=a.total,
            created_at=a.created_at,
        )
        for a in attempts[:10]
    ]

    recent_activity = (
        db.query(ActivityEvent)
        .filter(ActivityEvent.user_id == user.id)
        .order_by(ActivityEvent.created_at.desc(), ActivityEvent.id.desc())
        .limit(8)
        .all()
    )

    return DashboardOut(
        documents_count=int(documents_count),
        ready_documents_count=int(ready_documents_count),
        summaries_count=int(summaries_count),
        conversations_count=int(conversations_count),
        questions_asked_count=int(questions_asked_count),
        quizzes_count=int(quizzes_count),
        attempts_count=len(attempts),
        average_score=average_score,
        best_score=best_score,
        recent_scores=recent_scores,
        recent_activity=[ActivityEventOut.model_validate(e) for e in recent_activity],
    )


@router.get("/activity", response_model=ActivityPageOut)
def get_activity(
    category: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(ActivityEvent).filter(ActivityEvent.user_id == user.id)
    if category and category != "all":
        mapped = _FILTER_TYPE_MAP.get(category)
        if mapped:
            q = q.filter(ActivityEvent.type.in_(mapped))
        else:
            q = q.filter(ActivityEvent.type == category)

    total = q.count()
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
    rows = (
        q.order_by(ActivityEvent.created_at.desc(), ActivityEvent.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return ActivityPageOut(
        items=[ActivityEventOut.model_validate(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/summaries", response_model=list[SummaryOut])
def list_all_summaries(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(Summary)
        .options(joinedload(Summary.document))
        .filter(Summary.user_id == user.id)
        .order_by(Summary.created_at.desc(), Summary.id.desc())
        .all()
    )
    return [
        SummaryOut(
            id=s.id,
            document_id=s.document_id,
            document_filename=s.document.filename if s.document else "",
            executive_summary=s.executive_summary,
            detailed_summary=s.detailed_summary,
            key_points=list(s.key_points or []),
            topics=list(s.topics or []),
            technical_terms=[TechnicalTermOut(**t) for t in (s.technical_terms or [])],
            sections_summarised=s.sections_summarised,
            partial=s.partial,
            created_at=s.created_at,
        )
        for s in rows
    ]
