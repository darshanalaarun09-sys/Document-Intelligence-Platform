# Deployment Guide (GitHub · Supabase · Groq · Render · Vercel)

## 1. Supabase (PostgreSQL + pgvector + Private Storage)
1. Create a new Supabase project.
2. Open the SQL Editor and execute [`database/supabase_setup.sql`](../database/supabase_setup.sql).
3. Copy:
   - **Transaction/Session Pooler connection string** (IPv4 compatible; use `postgresql+psycopg://...`).
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

## 2. Groq (LLM API)
1. Create an API key in the Groq console (`https://console.groq.com`).
2. Default model: `llama-3.3-70b-versatile`.

## 3. Render (FastAPI Backend)
1. Connect your GitHub repository and deploy using [`render.yaml`](../render.yaml).
2. Provide all secret environment variables marked `sync: false`:
   - `DATABASE_URL`
   - `FRONTEND_URL` (e.g. `https://doc-ai-frontend-sable.vercel.app`)
   - `CORS_ORIGINS` (e.g. `https://doc-ai-frontend-sable.vercel.app`)
   - `GROQ_API_KEY`
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
   - Optional SMTP settings for verification/reset emails.
3. The Docker image bakes `BAAI/bge-small-en-v1.5`, runs as non-root `appuser`, executes `alembic upgrade head`, and starts Uvicorn.

## 4. Vercel (React Frontend)
1. Import the repository and set **Root Directory** to `frontend`.
2. Add environment variable: `VITE_API_URL=https://<your-render-service>.onrender.com`.
3. `frontend/vercel.json` handles SPA client-side routing rewrites.

## 5. Optional Keep-Alive
Set repository variable `BACKEND_HEALTH_URL` to `https://<your-render-service>.onrender.com/health` to enable `.github/workflows/keepalive.yml`.
