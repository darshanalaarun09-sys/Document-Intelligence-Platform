import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2 } from 'lucide-react';
import { api, ApiError, type QuizDetail } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { Alert, Badge, Button, Card, ConfirmDialog, Spinner } from '../components/ui';

export default function QuizTake() {
  const { quizId } = useParams();
  const navigate = useNavigate();
  const { success, error: toastError } = useToast();

  const [quiz, setQuiz] = useState<QuizDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [showUnansweredConfirm, setShowUnansweredConfirm] = useState(false);

  useEffect(() => {
    const id = Number(quizId);
    if (!id) {
      setError('Invalid quiz identifier.');
      setLoading(false);
      return;
    }
    api.quizzes
      .get(id)
      .then(setQuiz)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load quiz.'))
      .finally(() => setLoading(false));
  }, [quizId]);

  const doSubmit = async () => {
    if (!quiz) return;
    setSubmitting(true);
    try {
      const payload = quiz.questions.map((q) => ({
        question_id: q.id,
        selected_index: answers[q.id] ?? null,
      }));
      const attempt = await api.quizzes.submit(quiz.id, payload);
      success(`Scored ${attempt.score}/${attempt.total} (${attempt.percentage}%)`);
      navigate(`/history/${attempt.id}`, { replace: true });
    } catch (err) {
      toastError(err instanceof ApiError ? err.message : 'Failed to submit quiz.');
      setShowUnansweredConfirm(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitClick = () => {
    if (!quiz) return;
    const unanswered = quiz.questions.length - Object.keys(answers).length;
    if (unanswered > 0) {
      setShowUnansweredConfirm(true);
    } else {
      void doSubmit();
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner className="h-6 w-6 text-accent" />
      </div>
    );
  }

  if (error || !quiz) {
    return (
      <div className="space-y-4">
        <Alert tone="error">{error || 'Quiz not found.'}</Alert>
        <Link to="/quiz">
          <Button variant="secondary">Back to quizzes</Button>
        </Link>
      </div>
    );
  }

  const question = quiz.questions[currentIdx];
  const answeredCount = Object.keys(answers).length;
  const unansweredCount = quiz.questions.length - answeredCount;
  const progressPct = Math.round(((currentIdx + 1) / quiz.questions.length) * 100);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/quiz" className="mb-1 inline-flex items-center gap-1 text-xs text-muted hover:text-ink">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to quizzes
          </Link>
          <h1 className="text-xl font-bold text-ink">{quiz.document_filename}</h1>
        </div>
        <div className="flex items-center gap-2">
          <Badge
            tone={
              quiz.difficulty === 'hard' ? 'danger' : quiz.difficulty === 'easy' ? 'success' : 'warning'
            }
          >
            {quiz.difficulty}
          </Badge>
          <span className="text-xs text-muted">
            {answeredCount}/{quiz.questions.length} answered
          </span>
        </div>
      </div>

      {/* Progress bar */}
      <div className="h-2 overflow-hidden rounded-full bg-elevated">
        <div
          style={{ width: `${progressPct}%` }}
          className="h-full bg-gradient-to-r from-violet-600 to-indigo-500 transition-all"
        />
      </div>

      {/* Question dots */}
      <div className="flex flex-wrap gap-2">
        {quiz.questions.map((q, idx) => {
          const isCurrent = idx === currentIdx;
          const isAnswered = answers[q.id] !== undefined;
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => setCurrentIdx(idx)}
              className={`h-8 w-8 rounded-lg border text-xs font-semibold transition ${
                isCurrent
                  ? 'border-accent bg-accent text-white'
                  : isAnswered
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                    : 'border-line bg-surface text-muted hover:text-ink'
              }`}
            >
              {idx + 1}
            </button>
          );
        })}
      </div>

      {question && (
        <Card className="p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent-ink">
            Question {currentIdx + 1} of {quiz.questions.length}
          </p>
          <h2 className="mt-2 text-lg font-semibold leading-snug text-ink">{question.text}</h2>

          <div className="mt-6 space-y-3">
            {question.options.map((opt, optIdx) => {
              const selected = answers[question.id] === optIdx;
              const letter = String.fromCharCode(65 + optIdx);
              return (
                <button
                  key={optIdx}
                  type="button"
                  onClick={() => setAnswers((prev) => ({ ...prev, [question.id]: optIdx }))}
                  className={`flex w-full items-start gap-3 rounded-xl border p-4 text-left text-sm transition ${
                    selected
                      ? 'border-accent bg-accent-soft text-ink ring-1 ring-violet-500/40'
                      : 'border-line bg-elevated/50 text-ink/90 hover:border-violet-500/40'
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold ${
                      selected ? 'bg-accent text-white' : 'bg-subtle text-muted'
                    }`}
                  >
                    {letter}
                  </span>
                  <span className="flex-1 pt-0.5 leading-relaxed">{opt}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-8 flex items-center justify-between gap-3">
            <Button
              variant="secondary"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
            >
              <ArrowLeft className="h-4 w-4" /> Previous
            </Button>

            {currentIdx < quiz.questions.length - 1 ? (
              <Button onClick={() => setCurrentIdx((i) => Math.min(quiz.questions.length - 1, i + 1))}>
                Next <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button loading={submitting} onClick={handleSubmitClick}>
                <CheckCircle2 className="h-4 w-4" /> Submit quiz
              </Button>
            )}
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={showUnansweredConfirm}
        title="Submit with unanswered questions?"
        description={`You have ${unansweredCount} unanswered ${
          unansweredCount === 1 ? 'question' : 'questions'
        }. Unanswered questions will be marked incorrect.`}
        confirmLabel="Submit anyway"
        loading={submitting}
        onConfirm={() => void doSubmit()}
        onCancel={() => setShowUnansweredConfirm(false)}
      />
    </div>
  );
}
