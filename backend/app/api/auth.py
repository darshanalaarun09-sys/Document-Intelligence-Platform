from __future__ import annotations

from datetime import timedelta

import jwt
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import (
    create_access_token,
    create_purpose_token,
    decode_purpose_token,
    dummy_verify,
    hash_password,
    password_fingerprint,
    verify_password,
)
from app.deps import (
    get_current_user,
    get_db,
    get_email_sender,
    login_throttle,
    reset_limiter,
)
from app.models import ChatMessage, Document, Quiz, QuizAttempt, Summary, User
from app.schemas import (
    AuthConfigOut,
    AuthTokenOut,
    ChangePasswordIn,
    ForgotPasswordIn,
    LoginIn,
    MessageOut,
    RegisterIn,
    ResetPasswordIn,
    TokenIn,
    UpdateProfileIn,
    UsageOut,
    UserOut,
)
from app.services.activity import log_event
from app.services.email import EmailSender

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _send_verification_email(email_sender: EmailSender, user: User) -> None:
    s = get_settings()
    token = create_purpose_token(
        user.id,
        purpose="verify_email",
        expires_delta=timedelta(hours=s.verify_token_expire_hours),
    )
    link = f"{s.frontend_url.rstrip('/')}/verify-email?token={token}"
    try:
        email_sender.send(
            user.email,
            "Verify your DocAI email address",
            f"Hi {user.full_name},\n\nPlease verify your email address by opening:\n{link}\n\n"
            f"This link expires in {s.verify_token_expire_hours} hours.\n",
        )
    except Exception:
        # Avoid breaking registration/resend if SMTP has a transient failure.
        pass


def _send_reset_email(email_sender: EmailSender, user: User) -> None:
    s = get_settings()
    token = create_purpose_token(
        user.id,
        purpose="reset_password",
        expires_delta=timedelta(minutes=s.reset_token_expire_minutes),
        extra={"fp": password_fingerprint(user.hashed_password)},
    )
    link = f"{s.frontend_url.rstrip('/')}/reset-password?token={token}"
    try:
        email_sender.send(
            user.email,
            "Reset your DocAI password",
            f"Hi {user.full_name},\n\nReset your password by opening:\n{link}\n\n"
            f"This link is single-use and expires in {s.reset_token_expire_minutes} minutes.\n",
        )
    except Exception:
        pass


@router.get("/config", response_model=AuthConfigOut)
def auth_config():
    s = get_settings()
    return AuthConfigOut(
        email_enabled=s.email_configured,
        email_verification_required=s.email_verification_required,
        max_upload_mb=s.max_upload_mb,
        max_pdf_pages=s.max_pdf_pages,
        max_docs_per_user=s.max_docs_per_user,
    )


@router.post("/register", response_model=AuthTokenOut, status_code=status.HTTP_201_CREATED)
def register(
    body: RegisterIn,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
    email_sender: EmailSender = Depends(get_email_sender),
):
    email = body.email.strip().lower()
    existing = db.query(User).filter(User.email == email).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        email=email,
        full_name=body.full_name.strip(),
        hashed_password=hash_password(body.password),
        token_version=1,
        email_verified=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    background.add_task(_send_verification_email, email_sender, user)
    log_event(db, user_id=user.id, event_type="sign_in", title="Account created", detail="Signed up and signed in")

    token = create_access_token(user.id, user.token_version)
    return AuthTokenOut(access_token=token, user=UserOut.model_validate(user))


@router.post("/login", response_model=AuthTokenOut)
def login(body: LoginIn, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    locked, retry_after = login_throttle.is_locked(email)
    if locked:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed login attempts. Please try again later.",
            headers={"Retry-After": str(retry_after)},
        )

    user = db.query(User).filter(User.email == email).first()
    if user is None:
        dummy_verify(body.password)
        login_throttle.record_failure(email)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
        )

    if not verify_password(body.password, user.hashed_password):
        login_throttle.record_failure(email)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
        )

    login_throttle.clear(email)
    log_event(db, user_id=user.id, event_type="sign_in", title="Signed in", detail="Signed in")
    token = create_access_token(user.id, user.token_version)
    return AuthTokenOut(access_token=token, user=UserOut.model_validate(user))


@router.post("/logout", response_model=MessageOut)
def logout(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    log_event(db, user_id=user.id, event_type="sign_out", title="Signed out", detail="Signed out")
    return MessageOut(message="Signed out successfully.")


@router.get("/me", response_model=UserOut)
def get_me(user: User = Depends(get_current_user)):
    return UserOut.model_validate(user)


@router.patch("/me", response_model=UserOut)
def update_me(
    body: UpdateProfileIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user.full_name = body.full_name.strip()
    db.commit()
    db.refresh(user)
    log_event(db, user_id=user.id, event_type="profile_update", title="Profile updated", detail="Display name changed")
    return UserOut.model_validate(user)


@router.get("/usage", response_model=UsageOut)
def get_usage(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = get_settings()
    docs_used, storage_bytes = (
        db.query(func.count(Document.id), func.coalesce(func.sum(Document.size_bytes), 0))
        .filter(Document.user_id == user.id)
        .one()
    )
    summaries_count = db.query(func.count(Summary.id)).filter(Summary.user_id == user.id).scalar() or 0
    quizzes_count = db.query(func.count(Quiz.id)).filter(Quiz.user_id == user.id).scalar() or 0
    attempts_count = db.query(func.count(QuizAttempt.id)).filter(QuizAttempt.user_id == user.id).scalar() or 0
    chat_questions_count = (
        db.query(func.count(ChatMessage.id))
        .filter(ChatMessage.user_id == user.id, ChatMessage.role == "user")
        .scalar()
        or 0
    )
    return UsageOut(
        documents_used=int(docs_used or 0),
        documents_limit=s.max_docs_per_user,
        storage_bytes=int(storage_bytes or 0),
        max_upload_mb=s.max_upload_mb,
        max_pdf_pages=s.max_pdf_pages,
        summaries_count=int(summaries_count),
        quizzes_count=int(quizzes_count),
        attempts_count=int(attempts_count),
        chat_questions_count=int(chat_questions_count),
    )


@router.post("/change-password", response_model=AuthTokenOut)
def change_password(
    body: ChangePasswordIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(body.current_password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    user.hashed_password = hash_password(body.new_password)
    user.token_version += 1
    db.commit()
    db.refresh(user)
    log_event(
        db,
        user_id=user.id,
        event_type="password_change",
        title="Password changed",
        detail="All previous sessions were revoked",
    )
    token = create_access_token(user.id, user.token_version)
    return AuthTokenOut(access_token=token, user=UserOut.model_validate(user))


@router.post("/verify-email", response_model=MessageOut)
def verify_email(body: TokenIn, db: Session = Depends(get_db)):
    try:
        payload = decode_purpose_token(body.token, "verify_email")
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification link.",
        )

    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification link.",
        )
    if not user.email_verified:
        user.email_verified = True
        db.commit()
    return MessageOut(message="Your email address has been verified.")


@router.post("/resend-verification", response_model=MessageOut)
def resend_verification(
    background: BackgroundTasks,
    user: User = Depends(get_current_user),
    email_sender: EmailSender = Depends(get_email_sender),
):
    if user.email_verified:
        return MessageOut(message="Your email address is already verified.")
    allowed, retry_after = reset_limiter.allow(f"verify:{user.email.lower()}")
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Please wait before requesting another verification email.",
            headers={"Retry-After": str(retry_after)},
        )
    background.add_task(_send_verification_email, email_sender, user)
    return MessageOut(message="Verification email sent.")


@router.post("/forgot-password", response_model=MessageOut)
def forgot_password(
    body: ForgotPasswordIn,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
    email_sender: EmailSender = Depends(get_email_sender),
):
    email = body.email.strip().lower()
    allowed, retry_after = reset_limiter.allow(f"reset:{email}")
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many password reset requests. Please try again later.",
            headers={"Retry-After": str(retry_after)},
        )
    user = db.query(User).filter(User.email == email).first()
    if user is not None:
        background.add_task(_send_reset_email, email_sender, user)
    # Always return identical message to avoid disclosing registered emails.
    return MessageOut(message="If an account matches that email, a password reset link has been sent.")


@router.post("/reset-password", response_model=MessageOut)
def reset_password(body: ResetPasswordIn, db: Session = Depends(get_db)):
    try:
        payload = decode_purpose_token(body.token, "reset_password")
        user_id = int(payload["sub"])
        fp = str(payload.get("fp") or "")
    except (jwt.PyJWTError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset link.",
        )

    user = db.get(User, user_id)
    if user is None or not fp or password_fingerprint(user.hashed_password) != fp:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset link.",
        )

    user.hashed_password = hash_password(body.new_password)
    user.token_version += 1
    db.commit()
    login_throttle.clear(user.email)
    log_event(
        db,
        user_id=user.id,
        event_type="password_change",
        title="Password reset",
        detail="Password reset via single-use link; old sessions revoked",
    )
    return MessageOut(message="Your password has been reset. You can now sign in.")
