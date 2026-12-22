# Database Setup

DocAI uses **PostgreSQL 15+ with the `pgvector` extension** and manages schema changes via **Alembic**.

## Schema (9 tables)
1. `users` — accounts, bcrypt hash, `token_version`, `email_verified`
2. `documents` — uploaded PDF metadata, random `storage_path`, status
3. `chunks` — page-aware text passages + `vector(384)` embeddings
4. `chat_messages` — user & assistant messages with JSON source citations
5. `summaries` — executive, detailed, key points, topics, technical terms, `partial` flag
6. `quizzes` — quiz header and difficulty (`easy` | `medium` | `hard`)
7. `questions` — MCQ items, 4 options JSON, `correct_index`, explanation
8. `quiz_attempts` — scored attempts and per-question results JSON
9. `activity_events` — append-only audit log (`SET NULL` on document/quiz deletion)

## Migrations
From `backend/`:
```bash
alembic upgrade head
```

For Supabase deployments, run [`supabase_setup.sql`](./supabase_setup.sql) first to enable `vector` and create the private `documents` bucket. Use the **pooled IPv4 connection string** if deploying the API on an IPv4-only free host such as Render.
