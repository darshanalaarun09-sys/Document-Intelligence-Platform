from __future__ import annotations

import logging

from sqlalchemy.orm import Session

from app.models import ActivityEvent

logger = logging.getLogger("docai.activity")


def log_event(
    db: Session,
    *,
    user_id: int,
    event_type: str,
    title: str,
    detail: str = "",
    document_id: int | None = None,
    quiz_id: int | None = None,
) -> None:
    """Append an audit-log entry without ever breaking the caller's request."""
    try:
        ev = ActivityEvent(
            user_id=user_id,
            type=event_type,
            title=title[:255],
            detail=detail,
            document_id=document_id,
            quiz_id=quiz_id,
        )
        db.add(ev)
        db.commit()
    except Exception:
        logger.exception("Failed to log activity event %s for user %s", event_type, user_id)
        try:
            db.rollback()
        except Exception:
            pass
