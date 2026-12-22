from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session, joinedload

from app.deps import get_current_user, get_db, get_owned_quiz
from app.models import Question, Quiz, QuizAttempt, User
from app.schemas import (
    AttemptQuestionResultOut,
    QuestionPublicOut,
    QuizAttemptDetailOut,
    QuizAttemptSummaryOut,
    QuizDetailOut,
    QuizSubmitIn,
    QuizSummaryOut,
)
from app.services.activity import log_event

router = APIRouter(prefix="/api", tags=["quizzes"])


def _pct(score: int, total: int) -> int:
    if total <= 0:
        return 0
    return int(round((score / total) * 100))


def _attempt_to_summary(attempt: QuizAttempt, quiz: Quiz) -> QuizAttemptSummaryOut:
    return QuizAttemptSummaryOut(
        id=attempt.id,
        quiz_id=quiz.id,
        quiz_title=quiz.title,
        document_id=quiz.document_id,
        document_filename=quiz.document.filename if quiz.document else quiz.title,
        difficulty=quiz.difficulty,
        score=attempt.score,
        total=attempt.total,
        percentage=_pct(attempt.score, attempt.total),
        created_at=attempt.created_at,
    )


def _attempt_to_detail(attempt: QuizAttempt, quiz: Quiz) -> QuizAttemptDetailOut:
    summary = _attempt_to_summary(attempt, quiz)
    results = [AttemptQuestionResultOut(**r) for r in (attempt.answers or [])]
    return QuizAttemptDetailOut(**summary.model_dump(), results=results)


@router.get("/quizzes", response_model=list[QuizSummaryOut])
def list_quizzes(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    quizzes = (
        db.query(Quiz)
        .options(joinedload(Quiz.document), joinedload(Quiz.questions), joinedload(Quiz.attempts))
        .filter(Quiz.user_id == user.id)
        .order_by(Quiz.created_at.desc(), Quiz.id.desc())
        .all()
    )
    out: list[QuizSummaryOut] = []
    for q in quizzes:
        user_attempts = [a for a in q.attempts if a.user_id == user.id]
        best = max((_pct(a.score, a.total) for a in user_attempts), default=None)
        out.append(
            QuizSummaryOut(
                id=q.id,
                document_id=q.document_id,
                document_filename=q.document.filename if q.document else q.title,
                title=q.title,
                difficulty=q.difficulty,
                question_count=len(q.questions),
                attempt_count=len(user_attempts),
                best_score_percent=best,
                created_at=q.created_at,
            )
        )
    return out


@router.get("/quizzes/{quiz_id}", response_model=QuizDetailOut)
def get_quiz(
    quiz_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    quiz = get_owned_quiz(quiz_id, user, db)
    return QuizDetailOut(
        id=quiz.id,
        document_id=quiz.document_id,
        document_filename=quiz.document.filename if quiz.document else quiz.title,
        title=quiz.title,
        difficulty=quiz.difficulty,
        created_at=quiz.created_at,
        questions=[QuestionPublicOut.model_validate(q) for q in quiz.questions],
    )


@router.delete("/quizzes/{quiz_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_quiz(
    quiz_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    quiz = get_owned_quiz(quiz_id, user, db)
    db.delete(quiz)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/quizzes/{quiz_id}/submit", response_model=QuizAttemptDetailOut, status_code=status.HTTP_201_CREATED)
def submit_quiz(
    quiz_id: int,
    body: QuizSubmitIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    quiz = get_owned_quiz(quiz_id, user, db)
    q_map: dict[int, Question] = {q.id: q for q in quiz.questions}
    if not q_map:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Quiz has no questions.")

    selected_by_qid: dict[int, int | None] = {}
    for item in body.answers:
        if item.question_id not in q_map:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Answer references a question that does not belong to this quiz.",
            )
        if item.question_id in selected_by_qid:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Duplicate answers submitted for the same question.",
            )
        selected_by_qid[item.question_id] = item.selected_index

    results: list[dict] = []
    score = 0
    for q in quiz.questions:
        selected = selected_by_qid.get(q.id, None)
        is_correct = selected is not None and selected == q.correct_index
        if is_correct:
            score += 1
        results.append(
            {
                "question_id": q.id,
                "position": q.position,
                "text": q.text,
                "options": list(q.options),
                "selected_index": selected,
                "correct_index": q.correct_index,
                "is_correct": is_correct,
                "explanation": q.explanation,
            }
        )

    attempt = QuizAttempt(
        quiz_id=quiz.id,
        user_id=user.id,
        score=score,
        total=len(quiz.questions),
        answers=results,
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)

    log_event(
        db,
        user_id=user.id,
        event_type="quiz_completed",
        title=f"Quiz: {quiz.document.filename if quiz.document else quiz.title}",
        detail=f"Quiz completed · Scored {score}/{len(quiz.questions)}",
        document_id=quiz.document_id,
        quiz_id=quiz.id,
    )
    return _attempt_to_detail(attempt, quiz)


@router.get("/quizzes/{quiz_id}/attempts", response_model=list[QuizAttemptSummaryOut])
def list_quiz_attempts(
    quiz_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    quiz = get_owned_quiz(quiz_id, user, db)
    attempts = (
        db.query(QuizAttempt)
        .filter(QuizAttempt.quiz_id == quiz.id, QuizAttempt.user_id == user.id)
        .order_by(QuizAttempt.created_at.desc(), QuizAttempt.id.desc())
        .all()
    )
    return [_attempt_to_summary(a, quiz) for a in attempts]


@router.get("/attempts", response_model=list[QuizAttemptSummaryOut])
def list_all_attempts(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    attempts = (
        db.query(QuizAttempt)
        .options(joinedload(QuizAttempt.quiz).joinedload(Quiz.document))
        .filter(QuizAttempt.user_id == user.id)
        .order_by(QuizAttempt.created_at.desc(), QuizAttempt.id.desc())
        .all()
    )
    return [_attempt_to_summary(a, a.quiz) for a in attempts]


@router.get("/attempts/{attempt_id}", response_model=QuizAttemptDetailOut)
def get_attempt(
    attempt_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    attempt = (
        db.query(QuizAttempt)
        .options(joinedload(QuizAttempt.quiz).joinedload(Quiz.document))
        .filter(QuizAttempt.id == attempt_id, QuizAttempt.user_id == user.id)
        .first()
    )
    if attempt is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attempt not found.")
    return _attempt_to_detail(attempt, attempt.quiz)
