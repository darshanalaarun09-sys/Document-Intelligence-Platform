# DocAI — Document Intelligence Platform

A full-stack, multi-user **Retrieval-Augmented Generation (RAG)** platform that transforms uploaded text-based PDFs into an interactive, evidence-backed knowledge assistant with grounded Q&A, page-level citations, structured summaries, and auto-generated MCQ quizzes.

**Repository:** [github.com/darshanalaarun09-sys/Document-Intelligence-Platform](https://github.com/darshanalaarun09-sys/Document-Intelligence-Platform)  
**Capstone Project:** SR University · School of Computer Science and Artificial Intelligence (2026–2027)

---

## ✨ Features

### 📄 PDF Upload & Document Management
- **Drag-and-Drop Uploads:** Upload text-based PDFs (up to **10 MB**, **300 pages**, and **25 documents/user** by default) with real-time XHR upload progress.
- **Strict Validation:** Verifies `.pdf` extension, `%PDF-` magic bytes, non-empty size, page cap, encryption status, and extractable text (rejects scanned/image-only PDFs clearly because OCR is not yet enabled).
- **Asynchronous Indexing:** Background task chunks, embeds, and indexes each PDF while the UI polls live status (`processing` → `ready` / `failed`).
- **Preview & Safe Storage:** In-browser PDF preview modal, random `<user_id>/<uuid>.pdf` storage keys, and safe delete order (removes stored file before deleting the DB row).

### 💬 Grounded AI Chat with Page Citations
- **RAG Pipeline:** Retrieves the **top-5** most similar chunks using exact cosine distance (`<=>`) in PostgreSQL + `pgvector`.
- **Short Follow-Up Context:** Automatically prepends the previous user question when a follow-up is shorter than 40 characters (e.g. *"and why?"*).
- **Evidence-First Responses:** Powered by Groq-hosted `llama-3.3-70b-versatile` in strict JSON mode (`{found, answer, sources}`).
- **Expandable Citations:** Displays page-range chips (e.g. `pp. 9–11 · 53% match`) that expand to show the supporting excerpt.
- **Honest "Not Found":** Clearly informs the user when the document does not contain the answer rather than hallucinating.

### 📝 Structured Summaries
- **Rich Output:** Generates an executive summary (60–90 words), detailed summary (250–400 words), key points, topics covered, and a technical-terms glossary.
- **Map-Reduce for Long PDFs:** Single-pass up to `16,000` characters; switches to map-reduce (`9,000`-char sections, up to `6` evenly spaced sections) with an honest **partial coverage** badge for very long documents.
- **Caching & History:** Returns the latest saved summary unless `regenerate: true` is requested, preserving every earlier version in history.

### 🧠 MCQ Quiz Generator & History
- **Customizable Quizzes:** Generate **3–15** multiple-choice questions at **Easy**, **Medium**, or **Hard** difficulty from evenly sampled chunks across the document.
- **Anti-Bias & Fair Grading:** Strict Pydantic validation (4 distinct options, deduplication, retry once on invalid output), **server-side option shuffling**, and hidden answers/explanations until submission.
- **Attempt Tracking:** Single-question quiz-taking UI with unanswered confirmation warning, server-side scoring, quiz history stats, and per-question review with explanations.

### 📊 Dashboard, Audit Log & Multi-Theme UI
- **Live Workspace Dashboard:** Quick actions, 6 real-time statistic cards, recent quiz score trend chart, and latest activity feed.
- **Append-Only Activity Log:** Filterable (`All`, `Uploads`, `Chat`, `Summaries`, `Quizzes generated`, `Quizzes completed`, `Sign-ins`) and paginated audit trail; events survive document/quiz deletions via `SET NULL`.
- **Three Themes:** **Dark purple** (default), **Light**, and **System** appearance preferences persisted in the browser.

### 👥 Secure Multi-User Auth (JWT + Token Versioning)
- **bcrypt** password hashing with dummy-hash timing protection on unknown emails.
- **JWT Bearer Sessions (24h)** carrying a `tv` (`token_version`) claim; changing or resetting a password immediately revokes every earlier token.
- **Purpose-Bound Tokens:** Email verification and single-use password-reset tokens (bound to a password-hash fingerprint) cannot be reused as login tokens.
- **Brute-Force & Abuse Protection:** Login lockout after 5 failures in 15 minutes (`429`), reset request limit (`3/hour`), and per-user AI request rate limiting.

---

## ⚡ Document & RAG Pipeline Lifecycle

| Stage | Trigger | What Happens |
| --- | --- | --- |
| `upload` | `POST /api/documents` | Validates `.pdf`, `%PDF-`, size, pages, encryption, and text; saves file privately; creates row (`processing`) |
| `index` | FastAPI `BackgroundTasks` | Splits text into sentence/page-aware chunks (`1000` chars, `150` overlap), embeds 384-d vectors via FastEmbed (`BAAI/bge-small-en-v1.5`), bulk-inserts into `pgvector`, marks `ready` |
| `retrieve` | `POST /api/documents/:id/chat` | Embeds query, runs `1 - (embedding <=> q)` exact cosine search scoped to `(document_id, user_id)`, selects top-5 chunks |
| `generate` | Groq API (`llama-3.3-70b-versatile`) | Sends delimited `<excerpts>` + `<conversation>` marked untrusted data; validates JSON citations or returns `found: false` |

---

## 🛡️ Validation & Security

- **Row-Level Isolation:** Every query filters by `user_id`; foreign resources return `404` (no existence leak). Alembic migration `0002_features` enables **Row-Level Security (RLS)** on all 9 PostgreSQL tables.
- **Prompt-Injection Defences:** Document excerpts and conversation history are wrapped in XML delimiters and explicitly marked as untrusted data; the LLM has no tool-calling capability and responses are parsed as strict JSON.
- **Path-Traversal Protection:** User filenames are sanitised and never used as storage paths; `LocalStorage` resolves every path strictly inside its root directory.
- **Production Guardrails:** `ENVIRONMENT=production` refuses to start with a weak `SECRET_KEY`, `localhost` DB URL, missing `GROQ_API_KEY`, or test-only `hashing` embedder.
- **HTTP Security Headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Strict-Transport-Security` in production.
- **Safe Error Mapping:** Typed exceptions map cleanly to `400`, `401`, `403`, `404`, `409`, `413`, `415`, `422`, `429` (`Retry-After`), `502`, and `503` without leaking stack traces or API keys.

---

## 🧪 Automated Testing & DevOps

- **Backend (`backend/tests/`):** `pytest` suite across 5 files (`test_auth.py`, `test_documents.py`, `test_features.py`, `test_ai.py`, `test_services.py`) covering auth, lockout, token revocation, upload validation, isolation, storage errors, RAG citations, map-reduce summaries, quizzes, rate limits, chunking, Groq client, and security headers. Runs in GitHub Actions CI against real `pgvector/pgvector:pg16` with Alembic migrations.
- **Frontend (`frontend/src/test/`):** **4 test files / 18 Vitest tests** passing (API client, utils/validators, theme persistence, route guards, login/signup validation, chat citations).
- **Docker:** Production `backend/Dockerfile` (`python:3.12-slim`, non-root `appuser`, baked `BAAI/bge-small-en-v1.5` ONNX model, runs `alembic upgrade head` on start) + `docker-compose.yml` with `pgvector/pgvector:pg16` healthchecks.
- **CI/CD:** `.github/workflows/ci.yml` runs backend migrations + `pytest`, frontend `typecheck` + `test` + `build`, publishes Docker images to **GHCR**, and supports optional **Kubernetes** deployment (`k8s/docai.yaml`).

> **Note on test doubles:** Automated tests use a deterministic lexical `HashingEmbedder` and scripted `FakeLLMClient` so CI does not require external API calls or model downloads. They verify software behaviour, SQL vector ranking, and safeguards—not real-world BGE retrieval relevance or Llama 3.3 answer accuracy.

---

## 🚀 Getting Started

### Prerequisites
- **Node.js 20+** (Node 22 used in CI) & **npm 9+**
- **Python 3.12+** (if running backend outside Docker)
- **Docker Desktop** (recommended for PostgreSQL 16 + `pgvector`)
- **Groq API Key** (`https://console.groq.com`) for live chat, summaries, and quizzes

### Installation

1. **Clone the Repository**
   ```bash
   git clone https://github.com/darshanalaarun09-sys/Document-Intelligence-Platform.git
   cd Document-Intelligence-Platform
   ```

2. **Configure Environment Variables**
   ```powershell
   # Windows PowerShell
   Copy-Item backend\.env.example backend\.env
   Copy-Item frontend\.env.example frontend\.env
   ```
   *(On macOS/Linux use `cp`.)* Set `GROQ_API_KEY` (and a strong `SECRET_KEY` for production) inside `backend/.env`.

---

## 🏃 Running Locally

### Option 1: Docker Compose for Backend + Database (Recommended)
```bash
docker compose up --build
```
- API available at `http://localhost:8000` (docs at `http://localhost:8000/docs`, health at `http://localhost:8000/health`).
- PostgreSQL 16 + `pgvector` persists in the `pgdata` volume.

Then start the React frontend in a second terminal:
```bash
cd frontend
npm install
npm run dev
```
Open **`http://localhost:5173`** (Vite proxies `/api` and `/health` to port `8000`).

### Option 2: Manual Python Backend (against local/Supabase PostgreSQL with `pgvector`)
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate   # Windows (macOS/Linux: source .venv/bin/activate)
pip install -r requirements-dev.txt
alembic upgrade head
uvicorn app.main:app --reload
```

### Option 3: Connect Supabase PostgreSQL + Private Storage
1. Run [`database/supabase_setup.sql`](./database/supabase_setup.sql) in your Supabase SQL Editor.
2. Set `DATABASE_URL` (use the **pooled IPv4** connection string on IPv4-only hosts), `STORAGE_BACKEND=supabase`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` in `backend/.env`.
3. Verify `GET http://localhost:8000/health` returns `{"status":"ok","database":"ok"}`.

---

## 📖 Usage Guide

1. **Sign Up / Sign In:** Open `http://localhost:5173`, create an account, and land on the workspace **Dashboard**.
2. **Upload a PDF:** Go to **Documents**, drag & drop a text-based English PDF (max 10 MB / 300 pages), and wait for the **Ready** badge.
3. **Ask Questions:** Open **AI Chat**, pick your document, ask a question, and click any source chip (e.g. `pp. 2–3 · 61% match`) to inspect the supporting excerpt.
4. **Generate Summaries:** Open **Summaries** to create an executive & detailed breakdown, key points, topics, and glossary—or click **Regenerate** to save a new version.
5. **Create & Take Quizzes:** Open **Quiz Generator**, pick difficulty and question count (3–15), attempt one question at a time, submit for server-side grading, and review explanations in **Quiz History**.
6. **Monitor & Customize:** Check **Activity Log** for your filtered audit history and **Settings** to switch between **Dark purple**, **Light**, and **System** themes.

---

## 🔌 API Documentation

**Base URL (local):** `http://localhost:8000` (35 endpoints total: 34 router endpoints + `GET /health`)

### System
| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | API and PostgreSQL connectivity check |

### Auth (`/api/auth` — 12 endpoints)
| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/auth/config` | Public | Email availability, verification policy, upload limits |
| `POST` | `/api/auth/register` | Public | Register a new account and send verification email |
| `POST` | `/api/auth/login` | Public | Sign in and receive JWT bearer token |
| `POST` | `/api/auth/logout` | Auth | Log sign-out audit event |
| `GET` | `/api/auth/me` | Auth | Fetch current user profile |
| `PATCH` | `/api/auth/me` | Auth | Update display name |
| `GET` | `/api/auth/usage` | Auth | Storage usage, document quota, and feature counts |
| `POST` | `/api/auth/change-password` | Auth | Update password & revoke all previous JWT tokens |
| `POST` | `/api/auth/verify-email` | Public | Verify email using purpose-bound token |
| `POST` | `/api/auth/resend-verification` | Auth | Resend verification email (rate-limited) |
| `POST` | `/api/auth/forgot-password` | Public | Request single-use reset link (anti-enumeration) |
| `POST` | `/api/auth/reset-password` | Public | Reset password & revoke earlier sessions |

### Documents, Chat & Summaries (`/api/documents` — 12 endpoints)
| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/documents` | Auth | Upload PDF & queue background indexing |
| `GET` | `/api/documents` | Auth | List user's documents with counts & status |
| `GET` | `/api/documents/{id}` | Owner | Get document detail & indexing status |
| `DELETE` | `/api/documents/{id}` | Owner | Delete stored PDF and cascade-delete DB records |
| `GET` | `/api/documents/{id}/file` | Owner | Stream private PDF bytes for preview/download |
| `GET` | `/api/documents/{id}/summary` | Owner | Get latest summary for document |
| `POST` | `/api/documents/{id}/summary` | Owner (rate-limited) | Generate (or regenerate) structured summary |
| `GET` | `/api/documents/{id}/summaries` | Owner | List summary history for document |
| `GET` | `/api/documents/{id}/chat` | Owner | Get persisted chat messages & citations |
| `POST` | `/api/documents/{id}/chat` | Owner (rate-limited) | Ask grounded RAG question with page citations |
| `DELETE` | `/api/documents/{id}/chat` | Owner | Clear chat history for document |
| `POST` | `/api/documents/{id}/quizzes` | Owner (rate-limited) | Generate validated & shuffled MCQ quiz |

### Quizzes & Attempts (`/api` — 7 endpoints)
| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/quizzes` | Auth | List generated quizzes with attempt counts & best score |
| `GET` | `/api/quizzes/{id}` | Owner | Fetch quiz questions (correct answers omitted) |
| `DELETE` | `/api/quizzes/{id}` | Owner | Delete quiz and its attempts |
| `POST` | `/api/quizzes/{id}/submit` | Owner | Grade answers server-side & return explanations |
| `GET` | `/api/quizzes/{id}/attempts` | Owner | List attempts for one quiz |
| `GET` | `/api/attempts` | Auth | List all completed quiz attempts |
| `GET` | `/api/attempts/{id}` | Owner | Detailed per-question review of an attempt |

### Dashboard & Activity (`/api` — 3 endpoints)
| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/dashboard` | Auth | Real statistics, recent scores, latest 8 events |
| `GET` | `/api/activity` | Auth | Filtered & paginated audit log (`?category=&page=`) |
| `GET` | `/api/summaries` | Auth | List all summaries across documents |

### Example Requests & Responses

**`GET /health`**
```json
{ "status": "ok", "database": "ok" }
```

**`POST /api/documents/1/chat`** *(Header: `Authorization: Bearer <token>`)*
```json
{ "question": "What embedding model does the platform use?" }
```
Response (`200 OK`):
```json
{
  "user_message": { "id": 1, "role": "user", "content": "What embedding model does the platform use?", "sources": [] },
  "assistant_message": {
    "id": 2,
    "role": "assistant",
    "content": "The platform uses FastEmbed with the BAAI/bge-small-en-v1.5 model to generate 384-dimensional vectors.",
    "found": true,
    "sources": [
      { "chunk_id": 14, "page_start": 4, "page_end": 4, "snippet": "FastEmbed generates 384-dimensional vectors using BAAI/bge-small-en-v1.5...", "score": 0.7842 }
    ]
  },
  "found": true
}
```

**Common Status Codes:** `200 OK` · `201 Created` · `204 No Content` · `400 Bad Request` · `401 Unauthorized` · `403 Forbidden` · `404 Not Found` · `409 Conflict` · `413 Too Large` · `415 Unsupported Media Type` · `422 Unprocessable Entity` · `429 Rate Limited` · `502 Upstream/Storage Error` · `503 Service Unavailable`

---

## 📁 Project Structure

```text
Document-Intelligence-Platform/
├── .github/
│   └── workflows/
│       ├── ci.yml                # Backend pytest (pgvector), frontend checks, GHCR push, optional K8s deploy
│       └── keepalive.yml         # Optional scheduled /health ping
├── backend/
│   ├── alembic/
│   │   ├── env.py
│   │   └── versions/
│   │       ├── 0001_initial.py   # pgvector extension + core tables
│   │       └── 0002_features.py  # summaries, quiz_attempts, activity_events + RLS on all 9 tables
│   ├── app/
│   │   ├── api/                  # auth.py, documents.py, quizzes.py, dashboard.py
│   │   ├── core/                 # config.py, database.py, security.py
│   │   ├── services/             # pdf, chunking, embeddings, processing, llm, ai, storage, email, activity
│   │   ├── deps.py               # Auth, ownership, rate-limit dependencies
│   │   ├── main.py               # FastAPI app, CORS, security headers, /health
│   │   ├── models.py             # SQLAlchemy 2.0 models (9 tables) + PGVector type
│   │   └── schemas.py            # Pydantic v2 request/response contracts
│   ├── tests/                    # pytest suite (5 files)
│   ├── .dockerignore
│   ├── .env.example
│   ├── alembic.ini
│   ├── Dockerfile                # python:3.12-slim, non-root, baked BGE-small model
│   ├── requirements.txt
│   └── requirements-dev.txt
├── database/
│   ├── README.md
│   └── supabase_setup.sql        # pgvector extension + private documents bucket
├── deployment/
│   └── DEPLOYMENT.md             # Supabase + Groq + Render + Vercel guide
├── frontend/
│   ├── src/
│   │   ├── components/           # Layout, ui kit, DocSelect, RouteGuards, ThemeToggle, Logo, ActivityIcon
│   │   ├── context/              # AuthContext, ThemeContext, ToastContext
│   │   ├── lib/                  # api.ts (typed client + XHR upload), utils.ts
│   │   ├── pages/                # 6 public + 10 protected lazy-loaded pages
│   │   ├── test/                 # Vitest unit & component tests (4 files)
│   │   ├── App.tsx
│   │   ├── index.css             # Dark purple / Light / System design tokens
│   │   └── main.tsx
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   ├── tailwind.config.js
│   ├── tsconfig.json
│   ├── vercel.json               # SPA routing rewrites
│   └── vite.config.ts
├── k8s/
│   └── docai.yaml                # Optional pgvector StatefulSet + API Deployment (2 replicas) + Service
├── scripts/
│   └── e2e.sh                    # Smoke health check helper
├── docker-compose.yml            # Local PostgreSQL 16 (pgvector) + FastAPI stack
├── render.yaml                   # Render Docker web service blueprint
└── README.md
```

---

## 🛠️ Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 18, TypeScript 5.6, Vite 5, Tailwind CSS 3.4, Framer Motion, Lucide React, React Router 6 |
| **Backend** | Python 3.12, FastAPI, Uvicorn, SQLAlchemy 2.0, Alembic, Pydantic v2, pypdf, httpx |
| **Database & Storage** | PostgreSQL 16 + `pgvector` (9 tables, RLS enabled), Supabase Storage (private bucket) / local disk in dev |
| **AI & Embeddings** | FastEmbed (`BAAI/bge-small-en-v1.5`, 384-d local ONNX), Groq API (`llama-3.3-70b-versatile`) |
| **Auth & Security** | bcrypt, PyJWT (token versioning & purpose claims), CORS, security headers, rate limiting |
| **Testing & DevOps** | pytest, ReportLab, Vitest, Testing Library, Docker, Docker Compose, GitHub Actions, GHCR, Kubernetes, Render, Vercel |

---

## 🧪 Testing & Checks

```bash
# Backend (PostgreSQL + pgvector recommended; falls back to SQLite for local checks)
cd backend && pytest -q

# Frontend type-check, unit/component tests, and production build
cd frontend && npm run typecheck && npm test && npm run build
```

---

## 🔒 Data Privacy & Security

- ✅ Passwords hashed with **bcrypt** (never returned in API responses)
- ✅ Secrets excluded via `.gitignore` (`.env` never committed)
- ✅ `SECRET_KEY`, non-localhost `DATABASE_URL`, `GROQ_API_KEY`, and real embedder enforced when `ENVIRONMENT=production`
- ✅ Non-root `appuser` inside the production Docker image
- ✅ Row-Level Security (RLS) enabled on all 9 PostgreSQL tables
- ✅ Private PDF storage bucket accessed only by the backend via service-role key

---

## 🚢 Deployment

### Option A: Render + Vercel + Supabase (Free-Tier Stack)
See [`deployment/DEPLOYMENT.md`](./deployment/DEPLOYMENT.md) for the complete step-by-step guide using [`database/supabase_setup.sql`](./database/supabase_setup.sql), [`render.yaml`](./render.yaml), and [`frontend/vercel.json`](./frontend/vercel.json).

### Option B: Docker Compose
```bash
cp backend/.env.example backend/.env  # set GROQ_API_KEY
docker compose up --build
```

### Option C: GitHub Actions CI/CD & Kubernetes
`.github/workflows/ci.yml` runs on pushes and PRs to `main`:
1. **`backend`:** Runs Alembic migrations + `pytest` against `pgvector/pgvector:pg16`.
2. **`frontend`:** Runs `npm ci`, `npm run typecheck`, `npm test`, and `npm run build`.
3. **`publish`:** Builds & pushes `ghcr.io/darshanalaarun09-sys/document-intelligence-platform:<sha>` and `:latest` on pushes to `main`.
4. **`deploy` *(optional)*:** Runs when repository variable `ENABLE_K8S_DEPLOY=true` is set, applying secrets and [`k8s/docai.yaml`](./k8s/docai.yaml).

Required GitHub secrets for Kubernetes deploy: `KUBE_CONFIG` (base64), `DATABASE_URL`, `POSTGRES_PASSWORD`, `JWT_SECRET`, `GROQ_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.

---

## 🐛 Troubleshooting

- **Scanned / image-only PDF rejected (422):** OCR is not implemented in this version. Upload a born-digital, text-selectable PDF.
- **`503 The AI service is not configured`:** Set a valid `GROQ_API_KEY` in `backend/.env` and restart the server.
- **CORS error from frontend:** Ensure `FRONTEND_URL` and `CORS_ORIGINS` in the backend match your exact frontend origin (no trailing slash).
- **Render + Supabase connection timeout:** Use Supabase's **pooled IPv4** connection string (Session/Transaction Pooler) instead of the IPv6-only direct host.
- **Port 5173 or 8000 already in use (Windows):**
  ```powershell
  netstat -ano | findstr :8000
  taskkill /PID <PID> /F
  ```

---

## 🎯 Roadmap (Proposed Future Enhancements)

- OCR pipeline for scanned / image-only PDFs
- Multi-document reasoning and cross-document citations
- Labelled retrieval evaluation set & latency benchmarks
- Shared distributed rate limiter / login throttle (e.g., Redis)
- Multilingual embedding model support
- Cloud vector store option (e.g., Pinecone / pgvector HNSW index)
- Native or cross-platform mobile client
- Rich learning analytics dashboard

---

## ✅ Production Checklist

- [ ] Set a strong random `SECRET_KEY` (32+ chars) in production
- [ ] Restrict `FRONTEND_URL` and `CORS_ORIGINS` to your live frontend domain
- [ ] Use managed PostgreSQL + `pgvector` (e.g., Supabase) with pooled IPv4 string
- [ ] Enable HTTPS/TLS and keep `ENVIRONMENT=production`
- [ ] Configure SMTP credentials if enabling email verification enforcement
- [ ] Set `BACKEND_HEALTH_URL` repository variable if using `.github/workflows/keepalive.yml`
- [ ] Keep `.env`, API keys, and service-role credentials out of Git and CI logs

---

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/your-feature`)
3. Commit your changes (`git commit -m "Add your feature"`)
4. Push to the branch (`git push origin feature/your-feature`)
5. Open a Pull Request

---

**Last Updated:** December 2026  
**Local Verification Status:**
- ✅ Frontend `tsc --noEmit` passed (0 errors)
- ✅ Frontend Vitest suite passed (`4 files, 18 tests`)
- ✅ Frontend Vite production build passed (`5.40s`)
- ✅ Backend Python 3.12 syntax compilation passed (`app/`, `alembic/`, `tests/`)
- ℹ️ Backend `pytest` + Alembic migrations run against real `pgvector/pgvector:pg16` in GitHub Actions CI
