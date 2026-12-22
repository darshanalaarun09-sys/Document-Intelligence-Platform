import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import { api, ApiError, type QuizAttemptDetail } from '../lib/api';
import { formatDateTime } from '../lib/utils';
import { Alert, Badge, Button, Card, Spinner } from '../components/ui';

export default function AttemptReview() {
  const { attemptId } = useParams();
  const [attempt, setAttempt] = useState<QuizAttemptDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = Number(attemptId);
    if (!id) {
      setError('Invalid attempt identifier.');
      setLoading(false);
      return;
    }
    api.quizzes
      .attemptDetail(id)
      .then(setAttempt)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load attempt.'))
      .finally(() => setLoading(false));
  }, [attemptId]);

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner className="h-6 w-6 text-accent" />
      </div>
    );
  }

  if (error || !attempt) {
    return (
      <div className="space-y-4">
        <Alert tone="error">{error || 'Attempt not found.'}</Alert>
        <Link to="/history">
          <Button variant="secondary">Back to quiz history</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link to="/history" className="inline-flex items-center gap-1 text-xs text-muted hover:text-ink">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to quiz history
      </Link>

      <Card className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink">{attempt.document_filename}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
            <Badge
              tone={
                attempt.difficulty === 'hard'
                  ? 'danger'
                  : attempt.difficulty === 'easy'
                    ? 'success'
                    : 'warning'
              }
            >
              {attempt.difficulty}
            </Badge>
            <span>{formatDateTime(attempt.created_at)}</span>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p
              className={`text-3xl font-bold ${
                attempt.percentage >= 70
                  ? 'text-emerald-400'
                  : attempt.percentage >= 40
                    ? 'text-amber-400'
                    : 'text-rose-400'
              }`}
            >
              {attempt.percentage}%
            </p>
            <p className="text-xs text-muted">
              {attempt.score} / {attempt.total} correct
            </p>
          </div>
          <Link to={`/quiz/${attempt.quiz_id}/take`}>
            <Button variant="secondary" size="sm">
              <RotateCcw className="h-3.5 w-3.5" /> Retake
            </Button>
          </Link>
        </div>
      </Card>

      <div className="space-y-4">
        {attempt.results.map((r, idx) => (
          <Card key={r.question_id} className="p-6">
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                Question {idx + 1}
              </p>
              {r.is_correct ? (
                <Badge tone="success">
                  <CheckCircle2 className="h-3 w-3" /> Correct
                </Badge>
              ) : (
                <Badge tone="danger">
                  <XCircle className="h-3 w-3" /> Incorrect
                </Badge>
              )}
            </div>
            <h2 className="mt-2 text-base font-semibold text-ink">{r.text}</h2>

            <div className="mt-4 space-y-2">
              {r.options.map((opt, optIdx) => {
                const isCorrect = optIdx === r.correct_index;
                const isSelected = optIdx === r.selected_index;
                return (
                  <div
                    key={optIdx}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm ${
                      isCorrect
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                        : isSelected
                          ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                          : 'border-line bg-elevated/40 text-muted'
                    }`}
                  >
                    <span>
                      <strong className="mr-2">{String.fromCharCode(65 + optIdx)}.</strong>
                      {opt}
                    </span>
                    {isCorrect && <span className="shrink-0 text-xs font-semibold text-emerald-400">Answer</span>}
                    {isSelected && !isCorrect && (
                      <span className="shrink-0 text-xs font-semibold text-rose-400">Your choice</span>
                    )}
                  </div>
                );
              })}
            </div>

            {r.selected_index === null && (
              <p className="mt-2 text-xs text-amber-400">You left this question unanswered.</p>
            )}

            <div className="mt-4 rounded-xl border border-violet-500/20 bg-accent-soft/50 p-3.5 text-xs leading-relaxed text-ink/90">
              <strong className="text-accent-ink">Explanation: </strong>
              {r.explanation}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
