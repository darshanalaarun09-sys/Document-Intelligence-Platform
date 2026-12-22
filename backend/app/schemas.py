from __future__ import annotations

import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator


def _validate_password_strength(value: str) -> str:
    if len(value) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if len(value.encode("utf-8")) > 72:
        raise ValueError("Password must be at most 72 bytes.")
    if not re.search(r"[A-Za-z]", value) or not re.search(r"\d", value):
        raise ValueError("Password must contain at least one letter and one digit.")
    return value


# --- Auth ---

class AuthConfigOut(BaseModel):
    email_enabled: bool
    email_verification_required: bool
    max_upload_mb: int
    max_pdf_pages: int
    max_docs_per_user: int


class RegisterIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str

    @field_validator("full_name")
    @classmethod
    def _clean_name(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return v

    @field_validator("password")
    @classmethod
    def _check_pw(cls, v: str) -> str:
        return _validate_password_strength(v)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)


class UserOut(BaseModel):
    id: int
    email: EmailStr
    full_name: str
    email_verified: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class AuthTokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UpdateProfileIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)

    @field_validator("full_name")
    @classmethod
    def _clean_name(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return v


class ChangePasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str

    @field_validator("new_password")
    @classmethod
    def _check_pw(cls, v: str) -> str:
        return _validate_password_strength(v)


class TokenIn(BaseModel):
    token: str = Field(min_length=10)


class ForgotPasswordIn(BaseModel):
    email: EmailStr


class ResetPasswordIn(BaseModel):
    token: str = Field(min_length=10)
    new_password: str

    @field_validator("new_password")
    @classmethod
    def _check_pw(cls, v: str) -> str:
        return _validate_password_strength(v)


class MessageOut(BaseModel):
    message: str


class UsageOut(BaseModel):
    documents_used: int
    documents_limit: int
    storage_bytes: int
    max_upload_mb: int
    max_pdf_pages: int
    summaries_count: int
    quizzes_count: int
    attempts_count: int
    chat_questions_count: int


# --- Documents ---

class DocumentOut(BaseModel):
    id: int
    filename: str
    size_bytes: int
    page_count: int
    char_count: int
    status: str
    error: str | None = None
    created_at: datetime
    chunk_count: int = 0
    has_summary: bool = False
    chat_count: int = 0
    quiz_count: int = 0

    model_config = {"from_attributes": True}


# --- Chat ---

class CitationOut(BaseModel):
    chunk_id: int
    page_start: int
    page_end: int
    snippet: str
    score: float


class ChatAskIn(BaseModel):
    question: str = Field(min_length=1, max_length=1500)

    @field_validator("question")
    @classmethod
    def _strip_q(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Question cannot be empty.")
        return v


class ChatMessageOut(BaseModel):
    id: int
    role: str
    content: str
    sources: list[CitationOut] = Field(default_factory=list)
    created_at: datetime
    found: bool | None = None

    model_config = {"from_attributes": True}


class ChatAskOut(BaseModel):
    user_message: ChatMessageOut
    assistant_message: ChatMessageOut
    found: bool


# --- Summaries ---

class TechnicalTermOut(BaseModel):
    term: str
    definition: str


class SummaryGenerateIn(BaseModel):
    regenerate: bool = False


class SummaryOut(BaseModel):
    id: int
    document_id: int
    document_filename: str = ""
    executive_summary: str
    detailed_summary: str
    key_points: list[str]
    topics: list[str]
    technical_terms: list[TechnicalTermOut]
    sections_summarised: int
    partial: bool
    created_at: datetime

    model_config = {"from_attributes": True}


# --- Quizzes ---

Difficulty = Literal["easy", "medium", "hard"]


class QuizCreateIn(BaseModel):
    num_questions: int = Field(default=5, ge=3, le=15)
    difficulty: Difficulty = "medium"
    title: str | None = Field(default=None, max_length=255)


class QuestionPublicOut(BaseModel):
    id: int
    position: int
    text: str
    options: list[str]

    model_config = {"from_attributes": True}


class QuizSummaryOut(BaseModel):
    id: int
    document_id: int
    document_filename: str
    title: str
    difficulty: str
    question_count: int
    attempt_count: int
    best_score_percent: int | None = None
    created_at: datetime


class QuizDetailOut(BaseModel):
    id: int
    document_id: int
    document_filename: str
    title: str
    difficulty: str
    created_at: datetime
    questions: list[QuestionPublicOut]


class QuizSubmitAnswerIn(BaseModel):
    question_id: int
    selected_index: int | None = Field(default=None, ge=0, le=3)


class QuizSubmitIn(BaseModel):
    answers: list[QuizSubmitAnswerIn]


class AttemptQuestionResultOut(BaseModel):
    question_id: int
    position: int
    text: str
    options: list[str]
    selected_index: int | None
    correct_index: int
    is_correct: bool
    explanation: str


class QuizAttemptSummaryOut(BaseModel):
    id: int
    quiz_id: int
    quiz_title: str
    document_id: int
    document_filename: str
    difficulty: str
    score: int
    total: int
    percentage: int
    created_at: datetime


class QuizAttemptDetailOut(QuizAttemptSummaryOut):
    results: list[AttemptQuestionResultOut]


# --- Dashboard & Activity ---

class ActivityEventOut(BaseModel):
    id: int
    type: str
    title: str
    detail: str
    document_id: int | None = None
    quiz_id: int | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ActivityPageOut(BaseModel):
    items: list[ActivityEventOut]
    total: int
    page: int
    page_size: int
    total_pages: int


class RecentScoreOut(BaseModel):
    attempt_id: int
    quiz_title: str
    percentage: int
    score: int
    total: int
    created_at: datetime


class DashboardOut(BaseModel):
    documents_count: int
    ready_documents_count: int
    summaries_count: int
    conversations_count: int
    questions_asked_count: int
    quizzes_count: int
    attempts_count: int
    average_score: int | None = None
    best_score: int | None = None
    recent_scores: list[RecentScoreOut]
    recent_activity: list[ActivityEventOut]
