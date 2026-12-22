import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Award, History as HistoryIcon, Trophy } from 'lucide-react';
import { api, type QuizAttemptSummary } from '../lib/api';
import { formatDateTime } from '../lib/utils';
import { useToast } from '../context/ToastContext';
import { Badge, Button, Card, EmptyState, PageHeader, Spinner } from '../components/ui';

export default function History() {
  const { error: toastError } = useToast();
  const [attempts, setAttempts] = useState<QuizAttemptSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.quizzes
      .allAttempts()
      .then(setAttempts)
      .catch((err) => toastError(err instanceof Error ? err.message : 'Failed to load quiz history.'))
      .finally(() => setLoading(false));
  }, []);

  const totalAttempts = attempts.length;
  const avgScore =
    totalAttempts > 0
      ? Math.round(attempts.reduce((acc, a) => acc + a.percentage, 0) / totalAttempts)
      : null;
  const bestScore = totalAttempts > 0 ? Math.max(...attempts.map((a) => a.percentage)) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quiz History"
        subtitle="Every completed attempt, newest first. Open one to review the answers."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="flex items-center gap-4 p-5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
            <HistoryIcon className="h-5 w-5" />
          </div>
          <div>
            <p className="text-2xl font-bold text-ink">{totalAttempts}</p>
            <p className="text-xs text-muted">Attempts</p>
          </div>
        </Card>
        <Card className="flex items-center gap-4 p-5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <p className="text-2xl font-bold text-ink">{avgScore !== null ? `${avgScore}%` : '—'}</p>
            <p className="text-xs text-muted">Average score</p>
          </div>
        </Card>
        <Card className="flex items-center gap-4 p-5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
            <Award className="h-5 w-5" />
          </div>
          <div>
            <p className="text-2xl font-bold text-ink">{bestScore !== null ? `${bestScore}%` : '—'}</p>
            <p className="text-xs text-muted">Best score</p>
          </div>
        </Card>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner className="h-6 w-6 text-accent" />
        </div>
      ) : attempts.length === 0 ? (
        <EmptyState
          icon={<HistoryIcon className="h-6 w-6" />}
          title="No completed attempts yet"
          description="Generate and submit a quiz to track your progress and review explanations."
          action={
            <Link to="/quiz">
              <Button>Go to Quiz Generator</Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {attempts.map((a) => (
            <Card
              key={a.id}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-center gap-4">
                <div className="min-w-[60px] text-center">
                  <p
                    className={`text-xl font-bold ${
                      a.percentage >= 70
                        ? 'text-emerald-400'
                        : a.percentage >= 40
                          ? 'text-amber-400'
                          : 'text-rose-400'
                    }`}
                  >
                    {a.percentage}%
                  </p>
                  <p className="text-[11px] text-muted">
                    {a.score}/{a.total}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">{a.document_filename}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <Badge
                      tone={
                        a.difficulty === 'hard' ? 'danger' : a.difficulty === 'easy' ? 'success' : 'warning'
                      }
                    >
                      {a.difficulty}
                    </Badge>
                    <span>{formatDateTime(a.created_at)}</span>
                  </div>
                </div>
              </div>

              <Link
                to={`/history/${a.id}`}
                className="inline-flex items-center gap-1 text-sm font-medium text-accent-ink hover:underline"
              >
                Review <ArrowRight className="h-4 w-4" />
              </Link>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
