# DocAI — Document Intelligence Platform

Full-stack, multi-user **Retrieval-Augmented Generation (RAG)** web application for intelligent PDF analysis, grounded Q&A with page-level citations, structured summaries, and auto-generated MCQ quizzes.

> **Capstone Project** · SR University — School of Computer Science and Artificial Intelligence (2026–2027)

## Features
- **PDF Upload & Management** — drag-and-drop validation (`.pdf`, `%PDF-` signature, max 10 MB, max 300 pages, 25 docs/user), encrypted/image-only rejection, background indexing, in-browser preview, deletion.
- **RAG AI Chat with Citations** — `pypdf` extraction → sentence/page-aware chunking (`1000` chars / `150` overlap) → **FastEmbed** `BAAI/bge-small-en-v1.5` 384-d embeddings → **PostgreSQL + pgvector** cosine distance (`<=>`, top-5) → **Groq Llama 3.3 70B** grounded JSON responses with expandable page citations (or honest "not found").
- **Structured Summaries** — executive & detailed summaries, key points, topics, and technical term definitions; single-pass up to 16,000 chars and map-reduce (up to 6 evenly sampled 9,000-char sections with honest `partial` flag) for longer PDFs.
- **MCQ Quiz Generator & History** — 3–15 questions at Easy, Medium, or Hard difficulty, server-side option shuffling, hidden answers until submission, server-side scoring, explanations, attempt history, and review.
- **Dashboard, Activity Log & Settings** — live usage stats, recent quiz score chart, filterable/paginated append-only audit log, Dark purple / Light / System themes, storage quota tracking, profile & password management.
- **Security** — bcrypt hashing, token-versioned JWT sessions, purpose-bound verification & single-use reset tokens, login lockout (5 failures / 15 min), reset rate limit (3/hr), per-user AI rate limit, prompt-injection delimiters, CORS + security headers, path-traversal protection, and Row-Level Security (RLS) on all 9 database tables.

## Current Limitations
- Supports **text-based English PDFs only** (no OCR for scanned image-only PDFs).
- Single-document chat, summaries, and quizzes (multi-document reasoning is future work).

## Tech Stack
- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS 3.4, Framer Motion, Lucide React, React Router 6
- **Backend**: Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2, pypdf, bcrypt, PyJWT, httpx
- **Database & Storage**: PostgreSQL 16 + `pgvector` (9 tables), Supabase Storage (private bucket) / local disk in dev
- **AI**: FastEmbed (`BAAI/bge-small-en-v1.5`, 384-d local ONNX) + Groq (`llama-3.3-70b-versatile`)

## Local Quick Start

### 1. Database + Backend (Docker)
```bash
cp backend/.env.example backend/.env
# Add your GROQ_API_KEY in backend/.env
docker compose up --build
```

Or run manually against PostgreSQL with `pgvector`:
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate  # Windows
pip install -r requirements-dev.txt
cp .env.example .env
alembic upgrade head
uvicorn app.main:app --reload
```

### 2. Frontend
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:5173`.

## Testing
```bash
# Backend pytest suite
cd backend && pytest -q

# Frontend type-check, unit/component tests, and production build
cd frontend && npm run typecheck && npm test && npm run build
```

See [`deployment/DEPLOYMENT.md`](./deployment/DEPLOYMENT.md) for production deployment instructions (Supabase, Groq, Render, Vercel).
