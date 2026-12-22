import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ClipboardList, Play, Trash2 } from 'lucide-react';
import { api, ApiError, type Difficulty, type DocumentItem, type QuizSummary } from '../lib/api';
import { formatDateTime } from '../lib/utils';
import { useToast } from '../context/ToastContext';
import { DocSelect } from '../components/DocSelect';
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  PageHeader,
  Spinner,
} from '../components/ui';

const DIFFICULTIES: Array<{ value: Difficulty; title: string; desc: string }> = [
  { value: 'easy', title: 'Easy', desc: 'Recall of stated facts' },
  { value: 'medium', title: 'Medium', desc: 'Understanding ideas' },
  { value: 'hard', title: 'Hard', desc: 'Inference & subtle distractors' },
];

export default function Quiz() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { success, error: toastError } = useToast();

  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<number | ''>('');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [numQuestions, setNumQuestions] = useState(5);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<QuizSummary | null>(null);

  const loadAll = async () => {
    try {
      const [docList, quizList] = await Promise.all([api.documents.list(), api.quizzes.list()]);
      const ready = docList.filter((d) => d.status === 'ready');
      setDocs(ready);
      setQuizzes(quizList);
      setSelectedDocId((prev) => {
        if (prev && ready.some((d) => d.id === prev)) return prev;
        const fromParam = Number(params.get('doc'));
        if (fromParam && ready.some((d) => d.id === fromParam)) return fromParam;
        return ready[0]?.id ?? '';
      });
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Failed to load quizzes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleGenerate = async () => {
    if (!selectedDocId) return;
    setGenerating(true);
    setError(null);
    try {
      const created = await api.documents.createQuiz(selectedDocId, numQuestions, difficulty);
      success('Quiz generated! Good luck.');
      navigate(`/quiz/${created.id}/take`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to generate quiz.');
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.quizzes.delete(deleteTarget.id);
      setQuizzes((prev) => prev.filter((q) => q.id !== deleteTarget.id));
      success('Quiz deleted.');
      setDeleteTarget(null);
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Failed to delete quiz.');
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner className="h-6 w-6 text-accent" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Quiz Generator"
        subtitle="Create a multiple-choice quiz from any of your documents."
      />

      {docs.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-6 w-6" />}
          title="No ready documents"
          description="Upload and index a PDF before generating a multiple-choice quiz."
          action={
            <Link to="/documents">
              <Button>Go to Documents</Button>
            </Link>
          }
        />
      ) : (
        <Card className="max-w-2xl space-y-6 p-6">
          <DocSelect documents={docs} value={selectedDocId} onChange={setSelectedDocId} />

          <div>
            <p className="mb-2 text-xs font-medium text-muted">Difficulty</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {DIFFICULTIES.map((d) => {
                const active = difficulty === d.value;
                return (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => setDifficulty(d.value)}
                    className={`rounded-xl border p-3.5 text-left transition ${
                      active
                        ? 'border-accent bg-accent-soft ring-1 ring-violet-500/40'
                        : 'border-line bg-elevated/50 hover:border-violet-500/40'
                    }`}
                  >
                    <span className="block text-sm font-semibold text-ink">{d.title}</span>
                    <span className="mt-0.5 block text-[11px] text-muted">{d.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label htmlFor="quiz-count" className="text-xs font-medium text-muted">
                Number of questions
              </label>
              <span className="text-sm font-bold text-accent-ink">{numQuestions}</span>
            </div>
            <input
              id="quiz-count"
              type="range"
              min={3}
              max={15}
              value={numQuestions}
              onChange={(e) => setNumQuestions(Number(e.target.value))}
              className="docai-slider w-full cursor-pointer"
            />
            <div className="mt-1 flex justify-between text-[11px] text-muted">
              <span>3</span>
              <span>15</span>
            </div>
          </div>

          {error && <Alert tone="error">{error}</Alert>}

          <Button loading={generating} onClick={() => void handleGenerate()}>
            <Play className="h-4 w-4" /> Generate quiz
          </Button>
        </Card>
      )}

      {/* Existing quizzes */}
      <div>
        <h2 className="mb-3 text-base font-semibold text-ink">Your quizzes</h2>
        {quizzes.length === 0 ? (
          <Card className="px-6 py-8 text-center text-sm text-muted">
            Generated quizzes will appear here so you can retake them anytime.
          </Card>
        ) : (
          <div className="space-y-3">
            {quizzes.map((q) => (
              <Card
                key={q.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">{q.document_filename}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <Badge
                      tone={
                        q.difficulty === 'hard'
                          ? 'danger'
                          : q.difficulty === 'easy'
                            ? 'success'
                            : 'warning'
                      }
                    >
                      {q.difficulty}
                    </Badge>
                    <span>{q.question_count} questions</span>
                    <span>· {formatDateTime(q.created_at)}</span>
                    {q.attempt_count > 0 && (
                      <span>
                        · {q.attempt_count} {q.attempt_count === 1 ? 'attempt' : 'attempts'} · best{' '}
                        {q.best_score_percent}%
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Link to={`/quiz/${q.id}/take`}>
                    <Button size="sm">{q.attempt_count > 0 ? 'Retake' : 'Take quiz'}</Button>
                  </Link>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label="Delete quiz"
                    className="text-rose-400 hover:bg-rose-500/10"
                    onClick={() => setDeleteTarget(q)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete quiz?"
        description="Deleting this quiz will also remove all of its past attempts."
        confirmLabel="Delete"
        danger
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
