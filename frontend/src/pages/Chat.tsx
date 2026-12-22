import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  ChevronDown,
  ChevronUp,
  FileText,
  Send,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { api, ApiError, type ChatMessage, type Citation, type DocumentItem } from '../lib/api';
import { formatPageRange } from '../lib/utils';
import { useToast } from '../context/ToastContext';
import { DocSelect } from '../components/DocSelect';
import {
  Alert,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  PageHeader,
  Spinner,
} from '../components/ui';

function SourceChips({ sources }: { sources: Citation[] }) {
  const [expanded, setExpanded] = useState<number | null>(null);
  if (!sources || sources.length === 0) return null;

  return (
    <div className="mt-4 border-t border-line/70 pt-3">
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
        <FileText className="h-3 w-3" /> Sources
      </p>
      <div className="flex flex-wrap gap-2">
        {sources.map((src, idx) => {
          const pct = Math.round(src.score * 100);
          const isOpen = expanded === idx;
          return (
            <button
              key={`${src.chunk_id}-${idx}`}
              type="button"
              onClick={() => setExpanded(isOpen ? null : idx)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                isOpen
                  ? 'border-accent bg-accent-soft text-accent-ink'
                  : 'border-line bg-elevated/80 text-muted hover:border-violet-500/40 hover:text-ink'
              }`}
            >
              <span>
                {formatPageRange(src.page_start, src.page_end)} · {pct}% match
              </span>
              {isOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          );
        })}
      </div>
      {expanded !== null && sources[expanded] && (
        <div className="mt-2.5 rounded-xl border border-violet-500/25 bg-canvas/70 p-3 text-xs leading-relaxed text-muted">
          <p className="mb-1 font-semibold text-accent-ink">
            {formatPageRange(sources[expanded].page_start, sources[expanded].page_end)} excerpt
          </p>
          <p className="whitespace-pre-wrap">{sources[expanded].snippet}</p>
        </div>
      )}
    </div>
  );
}

export default function Chat() {
  const [params, setParams] = useSearchParams();
  const { success, error: toastError } = useToast();
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<number | ''>('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState('');
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [loadingChat, setLoadingChat] = useState(false);
  const [sending, setSending] = useState(false);
  const [lastError, setLastError] = useState<{ text: string; question: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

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
      setMessages([]);
      return;
    }
    setLoadingChat(true);
    setLastError(null);
    api.documents
      .chatHistory(selectedDocId)
      .then(setMessages)
      .catch((err) => toastError(err instanceof Error ? err.message : 'Failed to load chat history.'))
      .finally(() => setLoadingChat(false));
  }, [selectedDocId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [messages, sending]);

  const handleSelectDoc = (id: number | '') => {
    setSelectedDocId(id);
    if (id) setParams({ doc: String(id) });
  };

  const submitQuestion = async (textToAsk: string) => {
    const trimmed = textToAsk.trim();
    if (!selectedDocId || !trimmed || sending) return;
    setSending(true);
    setLastError(null);
    setQuestion('');
    try {
      const res = await api.documents.askChat(selectedDocId, trimmed);
      setMessages((prev) => [...prev, res.user_message, res.assistant_message]);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to get an answer.';
      setLastError({ text: msg, question: trimmed });
    } finally {
      setSending(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  const handleClearChat = async () => {
    if (!selectedDocId) return;
    try {
      await api.documents.clearChat(selectedDocId);
      setMessages([]);
      setConfirmClear(false);
      success('Chat history cleared.');
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Failed to clear chat.');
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
    <div className="flex flex-col gap-5">
      <PageHeader
        title="AI Chat"
        subtitle="Ask questions. Answers come only from the selected document, with sources."
        action={
          selectedDocId && messages.length > 0 ? (
            <Button variant="secondary" size="sm" onClick={() => setConfirmClear(true)}>
              <Trash2 className="h-3.5 w-3.5" /> Clear chat
            </Button>
          ) : null
        }
      />

      {docs.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title="No ready documents"
          description="Upload a text-based PDF and wait for it to finish indexing before starting a chat."
          action={
            <Link to="/documents">
              <Button>Go to Documents</Button>
            </Link>
          }
        />
      ) : (
        <>
          <div className="max-w-md">
            <DocSelect documents={docs} value={selectedDocId} onChange={handleSelectDoc} />
          </div>

          <Card className="flex min-h-[460px] flex-col overflow-hidden">
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {loadingChat ? (
                <div className="flex justify-center py-16">
                  <Spinner className="h-6 w-6 text-accent" />
                </div>
              ) : messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center text-muted">
                  <Bot className="mb-3 h-8 w-8 text-accent-ink/70" />
                  <p className="text-sm font-medium text-ink">Ask anything about this document</p>
                  <p className="mt-1 max-w-sm text-xs">
                    Answers are grounded strictly in the top-5 retrieved passages and always cite their pages.
                  </p>
                </div>
              ) : (
                messages.map((m) => {
                  const isUser = m.role === 'user';
                  const notFound = !isUser && m.found === false;
                  return (
                    <div key={m.id} className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}>
                      {!isUser && (
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
                          <Bot className="h-4 w-4" />
                        </div>
                      )}
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-[75%] ${
                          isUser
                            ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white'
                            : notFound
                              ? 'border border-amber-500/35 bg-amber-500/10 text-ink'
                              : 'border border-line bg-elevated/80 text-ink'
                        }`}
                      >
                        {notFound && (
                          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-amber-400">
                            <AlertTriangle className="h-3.5 w-3.5" /> Not found in document
                          </div>
                        )}
                        <p className="whitespace-pre-wrap">{m.content}</p>
                        {!isUser && <SourceChips sources={m.sources} />}
                      </div>
                      {isUser && (
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-elevated text-muted">
                          <UserIcon className="h-4 w-4" />
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              {sending && (
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
                    <Bot className="h-4 w-4" />
                  </div>
                  <div className="flex items-center gap-2 rounded-2xl border border-line bg-elevated/80 px-4 py-3 text-xs text-muted">
                    <Spinner className="h-3.5 w-3.5 text-accent" /> Searching document excerpts...
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {lastError && (
              <div className="border-t border-line px-5 py-3">
                <Alert tone="error">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>{lastError.text}</span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void submitQuestion(lastError.question)}
                    >
                      Retry
                    </Button>
                  </div>
                </Alert>
              </div>
            )}

            <form
              onSubmit={handleFormSubmit}
              className="flex items-center gap-2 border-t border-line bg-surface/90 p-3"
            >
              <input
                type="text"
                placeholder="Ask a question about this document..."
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                disabled={sending}
                className="flex-1 rounded-xl border border-line bg-elevated/70 px-4 py-2.5 text-sm text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none"
              />
              <Button type="submit" disabled={!question.trim() || sending} aria-label="Send question">
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </Card>
        </>
      )}

      <ConfirmDialog
        open={confirmClear}
        title="Clear chat history?"
        description="This permanently removes all conversation messages for the selected document."
        confirmLabel="Clear chat"
        danger
        onConfirm={() => void handleClearChat()}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}
