import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, BookOpen, Clock, RefreshCw, Sparkles } from 'lucide-react';
import { api, ApiError, type DocumentItem, type SummaryItem } from '../lib/api';
import { formatDateTime } from '../lib/utils';
import { useToast } from '../context/ToastContext';
import { DocSelect } from '../components/DocSelect';
import { Alert, Badge, Button, Card, EmptyState, PageHeader, Spinner } from '../components/ui';

export default function Summaries() {
  const [params, setParams] = useSearchParams();
  const { success, error: toastError } = useToast();

  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<number | ''>('');
  const [history, setHistory] = useState<SummaryItem[]>([]);
  const [activeSummary, setActiveSummary] = useState<SummaryItem | null>(null);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.documents
      .list()
      .then((list) => {
        const ready = list.filter((d) => d.status === 'ready');
        setDocs(ready);
        const fromParam = Number(params.get('doc'));
        if (fromParam && ready.some((d) => d.id === fromParam)) {
          setSelectedDocId(fromParam);
        } else if (ready.length > 0) {
          setSelectedDocId(ready[0].id);
        }
      })
      .catch((err) => toastError(err instanceof Error ? err.message : 'Failed to load documents.'))
      .finally(() => setLoadingDocs(false));
  }, []);

  useEffect(() => {
    if (!selectedDocId) {
      setHistory([]);
      setActiveSummary(null);
      return;
    }
    setLoadingHistory(true);
    setError(null);
    api.documents
      .summaries(selectedDocId)
      .then((rows) => {
        setHistory(rows);
        setActiveSummary(rows[0] ?? null);
      })
      .catch((err) => toastError(err instanceof Error ? err.message : 'Failed to load summaries.'))
      .finally(() => setLoadingHistory(false));
  }, [selectedDocId]);

  const handleGenerate = async (regenerate: boolean) => {
    if (!selectedDocId) return;
    setGenerating(true);
    setError(null);
    try {
      const created = await api.documents.generateSummary(selectedDocId, regenerate);
      setActiveSummary(created);
      setHistory((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
      success(regenerate ? 'New summary generated.' : 'Summary ready.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to generate summary.');
    } finally {
      setGenerating(false);
    }
  };

  if (loadingDocs) {
    return (
      <div className="flex justify-center py-20">
        <Spinner className="h-6 w-6 text-accent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Summaries"
        subtitle="Executive and detailed summaries, key points, topics and technical terms."
      />

      {docs.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-6 w-6" />}
          title="No ready documents"
          description="Upload and index a PDF before generating structured summaries."
          action={
            <Link to="/documents">
              <Button>Go to Documents</Button>
            </Link>
          }
        />
      ) : (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="max-w-md flex-1">
              <DocSelect
                documents={docs}
                value={selectedDocId}
                onChange={(id) => {
                  setSelectedDocId(id);
                  if (id) setParams({ doc: String(id) });
                }}
              />
            </div>
            <Button
              loading={generating}
              onClick={() => void handleGenerate(history.length > 0)}
              variant={history.length > 0 ? 'secondary' : 'primary'}
            >
              {history.length > 0 ? (
                <>
                  <RefreshCw className="h-4 w-4" /> Regenerate
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" /> Generate summary
                </>
              )}
            </Button>
          </div>

          {error && <Alert tone="error">{error}</Alert>}

          {loadingHistory ? (
            <div className="flex justify-center py-12">
              <Spinner className="h-6 w-6 text-accent" />
            </div>
          ) : history.length === 0 ? (
            <EmptyState
              icon={<Sparkles className="h-6 w-6" />}
              title="No summary yet"
              description="Generate a structured summary to get an executive overview, detailed breakdown, key points, topics, and technical term definitions."
              action={
                <Button loading={generating} onClick={() => void handleGenerate(false)}>
                  <Sparkles className="h-4 w-4" /> Generate summary
                </Button>
              }
            />
          ) : (
            <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
              {/* Saved summaries sidebar */}
              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
                  <Clock className="h-3.5 w-3.5" /> Saved summaries
                </p>
                <div className="space-y-2">
                  {history.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setActiveSummary(s)}
                      className={`w-full rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                        activeSummary?.id === s.id
                          ? 'border-accent bg-accent-soft text-ink'
                          : 'border-line bg-surface text-muted hover:border-violet-500/40 hover:text-ink'
                      }`}
                    >
                      <span className="block font-medium">{formatDateTime(s.created_at)}</span>
                      {s.partial && (
                        <span className="mt-1 inline-block text-[10px] text-amber-400">
                          Partial ({s.sections_summarised} sections)
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Active summary details */}
              {activeSummary && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                    <span>
                      {activeSummary.document_filename} · {formatDateTime(activeSummary.created_at)}
                    </span>
                    {activeSummary.partial && (
                      <Badge tone="warning">
                        <AlertTriangle className="h-3 w-3" /> Partial coverage ({activeSummary.sections_summarised}{' '}
                        sampled sections)
                      </Badge>
                    )}
                  </div>

                  <Card className="p-6">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-accent-ink">
                      Executive Summary
                    </h2>
                    <p className="mt-3 text-sm leading-relaxed text-ink">
                      {activeSummary.executive_summary}
                    </p>
                  </Card>

                  <Card className="p-6">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-accent-ink">
                      Detailed Summary
                    </h2>
                    <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink/90">
                      {activeSummary.detailed_summary}
                    </p>
                  </Card>

                  <div className="grid gap-5 md:grid-cols-2">
                    <Card className="p-6">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-accent-ink">
                        Key Points
                      </h2>
                      <ul className="mt-3 space-y-2 text-sm text-ink/90">
                        {activeSummary.key_points.map((kp, i) => (
                          <li key={i} className="flex gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                            <span>{kp}</span>
                          </li>
                        ))}
                      </ul>
                    </Card>

                    <Card className="p-6">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-accent-ink">
                        Topics Covered
                      </h2>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {activeSummary.topics.map((topic, i) => (
                          <Badge key={i} tone="accent">
                            {topic}
                          </Badge>
                        ))}
                      </div>
                    </Card>
                  </div>

                  {activeSummary.technical_terms.length > 0 && (
                    <Card className="p-6">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-accent-ink">
                        Technical Terms
                      </h2>
                      <dl className="mt-4 divide-y divide-line">
                        {activeSummary.technical_terms.map((t, i) => (
                          <div key={i} className="py-2.5 first:pt-0 last:pb-0">
                            <dt className="text-sm font-semibold text-ink">{t.term}</dt>
                            <dd className="mt-0.5 text-sm text-muted">{t.definition}</dd>
                          </div>
                        ))}
                      </dl>
                    </Card>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
