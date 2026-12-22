-- DocAI Supabase setup script
-- Run in the Supabase SQL Editor before deploying the backend.

-- 1. Enable pgvector extension (also executed by Alembic migration 0001_initial)
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Create private storage bucket for uploaded PDFs
INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', false)
ON CONFLICT (id) DO NOTHING;

-- 3. Notes:
-- - The FastAPI backend accesses Storage via the service_role key only.
-- - No public policies are added to the bucket so files remain private.
-- - Alembic migration 0002_features enables Row-Level Security (RLS) on all 9
--   application tables with no anon/authenticated policies, denying public
--   PostgREST access while the backend (table owner) operates normally.
