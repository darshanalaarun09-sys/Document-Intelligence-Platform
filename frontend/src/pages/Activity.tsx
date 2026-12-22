import { useEffect, useState } from 'react';
import { Activity as ActivityIconLucide, ChevronLeft, ChevronRight } from 'lucide-react';
import { api, type ActivityPage } from '../lib/api';
import { formatRelativeTime } from '../lib/utils';
import { useToast } from '../context/ToastContext';
import { ActivityIcon } from '../components/ActivityIcon';
import { Button, Card, EmptyState, PageHeader, Spinner } from '../components/ui';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'uploads', label: 'Uploads' },
  { key: 'chat', label: 'Chat' },
  { key: 'summaries', label: 'Summaries' },
  { key: 'quizzes_generated', label: 'Quizzes generated' },
  { key: 'quizzes_completed', label: 'Quizzes completed' },
  { key: 'sign_ins', label: 'Sign-ins' },
];

export default function Activity() {
  const { error: toastError } = useToast();
  const [category, setCategory] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ActivityPage | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.dashboard
      .activity(category, page, 20)
      .then(setData)
      .catch((err) => toastError(err instanceof Error ? err.message : 'Failed to load activity log.'))
      .finally(() => setLoading(false));
  }, [category, page]);

  const handleCategory = (key: string) => {
    setCategory(key);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Activity & Audit Log"
        subtitle="A record of what you've actually done in DocAI. Entries are never edited or invented."
      />

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const active = category === f.key;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => handleCategory(f.key)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                active
                  ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-glow'
                  : 'border border-line bg-surface text-muted hover:border-violet-500/40 hover:text-ink'
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner className="h-6 w-6 text-accent" />
        </div>
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={<ActivityIconLucide className="h-6 w-6" />}
          title="No matching activity"
          description="Actions you take in this category will appear here chronologically."
        />
      ) : (
        <Card className="divide-y divide-line">
          {data.items.map((ev) => (
            <div key={ev.id} className="flex items-center gap-3.5 px-5 py-3.5">
              <ActivityIcon type={ev.type} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{ev.title}</p>
                {ev.detail && <p className="truncate text-xs text-muted">{ev.detail}</p>}
              </div>
              <span className="shrink-0 text-xs text-muted">{formatRelativeTime(ev.created_at)}</span>
            </div>
          ))}
        </Card>
      )}

      {data && data.total_pages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted">
          <span>
            Page {data.page} of {data.total_pages} · {data.total} total events
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Previous
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= data.total_pages}
              onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
