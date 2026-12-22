import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  ClipboardList,
  Database,
  FileText,
  MessageSquare,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Logo } from '../components/Logo';
import { ThemeToggle } from '../components/ThemeToggle';
import { Button, Card } from '../components/ui';

const FEATURES = [
  {
    icon: FileText,
    title: 'PDF Upload & Management',
    desc: 'Drag-and-drop digital PDFs up to 10 MB / 300 pages with live processing status, preview, and secure private storage.',
  },
  {
    icon: MessageSquare,
    title: 'Grounded AI Chat',
    desc: 'Ask natural-language questions answered strictly from your document with expandable page-level citations and similarity scores.',
  },
  {
    icon: BookOpen,
    title: 'Structured Summaries',
    desc: 'Generate executive and detailed summaries, key points, topics, and technical term glossaries with saved history.',
  },
  {
    icon: ClipboardList,
    title: 'MCQ Quiz Generator',
    desc: 'Create 3–15 question quizzes at easy, medium, or hard difficulty with server-side option shuffling, scoring, and review.',
  },
];

const PIPELINE = [
  { step: '01', title: 'Upload PDF', detail: 'Validate & store privately' },
  { step: '02', title: 'Extract & Chunk', detail: 'pypdf · 1,000 chars / 150 overlap' },
  { step: '03', title: 'Embed Vectors', detail: 'BGE-small 384-d in pgvector' },
  { step: '04', title: 'Retrieve Top-5', detail: 'Exact cosine distance search' },
  { step: '05', title: 'Answer + Pages', detail: 'Groq Llama 3.3 70B citations' },
];

export default function Landing() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/75 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/">
            <Logo showSubtitle />
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            {user ? (
              <Link to="/dashboard">
                <Button size="sm">
                  Go to Dashboard <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/login">
                  <Button variant="ghost" size="sm">
                    Sign in
                  </Button>
                </Link>
                <Link to="/signup">
                  <Button size="sm">Get started</Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-20 pt-16 sm:px-6 sm:pt-24">
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="text-center"
        >
          <span className="inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-accent-soft px-3.5 py-1 text-xs font-medium text-accent-ink">
            <Sparkles className="h-3.5 w-3.5" />
            Retrieval-Augmented Generation · Evidence-First PDF Analysis
          </span>
          <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-extrabold tracking-tight text-ink sm:text-6xl">
            Turn long PDFs into{' '}
            <span className="bg-gradient-to-r from-violet-400 via-fuchsia-400 to-indigo-400 bg-clip-text text-transparent">
              verifiable answers
            </span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
            Upload a document, ask questions backed by page-level citations, create structured summaries, and test your recall with auto-generated multiple-choice quizzes.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link to={user ? '/dashboard' : '/signup'}>
              <Button size="lg">
                {user ? 'Open Dashboard' : 'Start for free'} <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link to="/login">
              <Button variant="secondary" size="lg">
                Sign in to workspace
              </Button>
            </Link>
          </div>
        </motion.section>

        <section className="mt-20 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ icon: Icon, title, desc }) => (
            <Card key={title} className="p-6 transition hover:border-violet-500/40">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="text-base font-semibold text-ink">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{desc}</p>
            </Card>
          ))}
        </section>

        <section className="mt-20">
          <div className="mb-8 text-center">
            <h2 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              How the RAG pipeline works
            </h2>
            <p className="mt-2 text-sm text-muted">
              Indexing runs once after upload; semantic retrieval runs on every question.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-5">
            {PIPELINE.map((item) => (
              <Card key={item.step} className="p-4">
                <span className="text-xs font-bold text-accent-ink">{item.step}</span>
                <h3 className="mt-1 text-sm font-semibold text-ink">{item.title}</h3>
                <p className="mt-1 text-xs text-muted">{item.detail}</p>
              </Card>
            ))}
          </div>
        </section>

        <section className="mt-20 grid gap-5 md:grid-cols-2">
          <Card className="p-6">
            <div className="mb-3 flex items-center gap-2.5 text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
              <h3 className="font-semibold text-ink">Security Built In</h3>
            </div>
            <p className="text-sm leading-relaxed text-muted">
              bcrypt password hashing, token-versioned JWT sessions, login lockout, email verification, single-use password reset, per-user rate limiting, prompt-injection delimiters, and row-level data isolation across all nine tables.
            </p>
          </Card>
          <Card className="p-6">
            <div className="mb-3 flex items-center gap-2.5 text-violet-400">
              <Database className="h-5 w-5" />
              <h3 className="font-semibold text-ink">Current Scope & Transparency</h3>
            </div>
            <p className="text-sm leading-relaxed text-muted">
              Designed for text-based English PDFs (up to 10 MB, 300 pages, 25 documents per user). Scanned image-only PDFs are rejected clearly because OCR is not yet enabled, and every answer refuses to guess when evidence is missing.
            </p>
          </Card>
        </section>
      </main>

      <footer className="border-t border-line py-8 text-center text-xs text-muted">
        <p>DocAI — Document Intelligence Platform · Built with React, FastAPI, PostgreSQL/pgvector, FastEmbed & Groq</p>
      </footer>
    </div>
  );
}
