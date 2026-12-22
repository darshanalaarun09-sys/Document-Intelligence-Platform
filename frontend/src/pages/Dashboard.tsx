import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  BookOpen,
  ClipboardList,
  FileText,
  MessageSquare,
  Sparkles,
  Trophy,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, type DashboardData } from '../lib/api';
import { formatRelativeTime } from '../lib/utils';
import { ActivityIcon } from '../components/ActivityIcon';
import { Alert, Card, Skeleton } from '../components/ui';

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api.dashboard
      .get()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const firstName = user?.full_name.split(' ')[0] || user?.full_name || 'there';

  const quickActions = [
    { to: '/documents', label: 'Upload a PDF', icon: Upload },
    { to: '/chat', label: 'Ask a question', icon: MessageSquare },
    { to: '/summaries', label: 'Summarise', icon: Sparkles },
    { to: '/quiz', label: 'Take a quiz', icon: ClipboardList },
  ];

  const stats = data
    ? [
        {
          label: 'Documents',
          value: String(data.documents_count),
          sub: `${data.ready_documents_count} ready`,
          icon: FileText,
        },
        {
          label: 'AI conversations',
          value: String(data.conversations_count),
          sub: `${data.questions_asked_count} questions asked`,
          icon: MessageSquare,
        },
        {
          label: 'Summaries generated',
          value: String(data.summaries_count),
          sub: 'Saved to history',
          icon: Sparkles,
        },
        {
          label: 'Quizzes completed',
          value: String(data.attempts_count),
          sub: `${data.quizzes_count} generated`,
          icon: ClipboardList,
        },
        {
          label: 'Average score',
          value: data.average_score !== null ? `${data.average_score}%` : '—',
          sub: 'Across all attempts',
          icon: Trophy,
        },
        {
          label: 'Best score',
          value: data.best_score !== null ? `${data.best_score}%` : '—',
          sub: 'Personal record',
          icon: Award,
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Welcome back, {firstName}
        </h1>
        <p className="mt-1 text-sm text-muted">Here&apos;s what&apos;s happening in your workspace.</p>
      </div>

      {/* 4 quick actions */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {quickActions.map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to}>
            <Card className="flex items-center gap-3 px-4 py-3.5 transition hover:border-violet-500/50 hover:bg-elevated/80">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
                <Icon className="h-4 w-4" />
              </div>
              <span className="text-sm font-medium text-ink">{label}</span>
            </Card>
          </Link>
        ))}
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      {/* 6 stat cards */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {stats.map(({ label, value, sub, icon: Icon }) => (
            <Card key={label} className="flex items-center gap-4 p-5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-violet-500/20 bg-accent-soft text-accent-ink">
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-2xl font-bold tracking-tight text-ink">{value}</p>
                <p className="text-xs font-medium text-muted">{label}</p>
                <p className="mt-0.5 text-[11px] text-muted/80">{sub}</p>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Bottom panels: Recent quiz scores & Recent activity */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Recent quiz scores</h2>
            <Link to="/history" className="text-xs font-medium text-accent-ink hover:underline">
              Quiz history
            </Link>
          </div>
          {loading ? (
            <Skeleton className="h-44" />
          ) : data && data.recent_scores.length > 0 ? (
            <div className="flex h-44 items-end gap-3 pt-4">
              {[...data.recent_scores].reverse().map((s) => (
                <Link
                  key={s.attempt_id}
                  to={`/history/${s.attempt_id}`}
                  title={`${s.quiz_title}: ${s.score}/${s.total} (${s.percentage}%)`}
                  className="group flex flex-1 flex-col items-center gap-2"
                >
                  <span className="text-[11px] font-medium text-muted group-hover:text-ink">
                    {s.percentage}%
                  </span>
                  <div className="relative flex h-28 w-full max-w-[44px] items-end overflow-hidden rounded-lg bg-elevated">
                    <div
                      style={{ height: `${Math.max(8, s.percentage)}%` }}
                      className="w-full rounded-t-lg bg-gradient-to-t from-violet-600 to-indigo-400 transition-all group-hover:from-violet-500 group-hover:to-fuchsia-400"
                    />
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="flex h-44 flex-col items-center justify-center text-center text-sm text-muted">
              <BookOpen className="mb-2 h-6 w-6 opacity-50" />
              <p>Complete a quiz to see your score trend here.</p>
            </div>
          )}
        </Card>

        <Card className="p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Recent activity</h2>
            <Link to="/activity" className="text-xs font-medium text-accent-ink hover:underline">
              View all
            </Link>
          </div>
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : data && data.recent_activity.length > 0 ? (
            <ul className="space-y-3">
              {data.recent_activity.slice(0, 6).map((ev) => (
                <li key={ev.id} className="flex items-center gap-3">
                  <ActivityIcon type={ev.type} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{ev.title}</p>
                    <p className="truncate text-xs text-muted">{ev.detail}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-muted">
                    {formatRelativeTime(ev.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex h-44 items-center justify-center text-sm text-muted">
              No activity yet. Upload a PDF to get started.
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
