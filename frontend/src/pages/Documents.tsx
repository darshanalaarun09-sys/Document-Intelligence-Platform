import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  CloudUpload,
  Eye,
  FileText,
  MessageSquare,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api, ApiError, type DocumentItem, type Usage } from '../lib/api';
import { formatBytes, formatDateTime, validatePdfFile } from '../lib/utils';
import { useToast } from '../context/ToastContext';
import { Alert, Badge, Button, Card, ConfirmDialog, EmptyState, PageHeader, Spinner } from '../components/ui';

export default function Documents() {
  const { success, error: toastError } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [loading, setLoading] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<DocumentItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [previewDoc, setPreviewDoc] = useState<DocumentItem | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [docList, usageData] = await Promise.all([api.documents.list(), api.auth.usage()]);
      setDocs(docList);
      setUsage(usageData);
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Failed to load documents.');
    } finally {
      setLoading(false);
    }
  }, [toastError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Poll while any document is still processing
  useEffect(() => {
    const hasProcessing = docs.some((d) => d.status === 'processing');
    if (!hasProcessing) return;
    const timer = window.setInterval(() => {
      void loadData();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [docs, loadData]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFile = async (file: File | undefined | null) => {
    if (!file) return;
    setUploadError(null);
    const maxMb = usage?.max_upload_mb ?? 10;
    const validationErr = validatePdfFile(file, maxMb);
    if (validationErr) {
      setUploadError(validationErr);
      return;
    }

    setUploading(true);
    setProgress(0);
    try {
      await api.documents.upload(file, setProgress);
      success(`Uploaded ${file.name}. Indexing in background...`);
      await loadData();
    } catch (err) {
      setUploadError(err instanceof ApiError ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      setProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void handleFile(e.dataTransfer.files?.[0]);
  };

  const openPreview = async (doc: DocumentItem) => {
    setPreviewDoc(doc);
    setPreviewLoading(true);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    try {
      const url = await api.documents.previewUrl(doc.id);
      setPreviewUrl(url);
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Unable to preview PDF.');
      setPreviewDoc(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const closePreview = () => {
    setPreviewDoc(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.documents.delete(deleteTarget.id);
      success(`Deleted ${deleteTarget.filename}.`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Failed to delete document.');
    } finally {
      setDeleting(false);
    }
  };

  const maxMb = usage?.max_upload_mb ?? 10;
  const maxPages = usage?.max_pdf_pages ?? 300;
  const docLimit = usage?.documents_limit ?? 25;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Documents"
        subtitle="Upload PDFs to chat with, summarise and quiz yourself on."
      />

      {/* Drag & drop upload area */}
      <Card
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex flex-col items-center justify-center border-2 border-dashed px-6 py-10 text-center transition ${
          dragging ? 'border-accent bg-accent-soft/60' : 'border-line hover:border-violet-500/40'
        }`}
      >
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-ink">
          <CloudUpload className="h-6 w-6" />
        </div>
        <h2 className="text-base font-semibold text-ink">Drag &amp; drop a PDF here</h2>
        <p className="mt-1 text-xs text-muted">
          PDF only · up to {maxMb} MB · up to {maxPages} pages · text-based (not scanned images)
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => void handleFile(e.target.files?.[0])}
        />

        <div className="mt-4">
          <Button
            loading={uploading}
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
          >
            {uploading ? `Uploading ${progress}%` : 'Choose file'}
          </Button>
        </div>

        {uploading && (
          <div className="mt-4 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-elevated">
            <div
              style={{ width: `${progress}%` }}
              className="h-full bg-gradient-to-r from-violet-500 to-indigo-500 transition-all"
            />
          </div>
        )}
      </Card>

      {uploadError && <Alert tone="error">{uploadError}</Alert>}

      {usage && (
        <p className="text-xs text-muted">
          {usage.documents_used} of {docLimit} documents used · {formatBytes(usage.storage_bytes)} stored
        </p>
      )}

      {/* Document list */}
      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner className="h-6 w-6 text-accent" />
        </div>
      ) : docs.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title="No documents yet"
          description="Upload your first text-based PDF above to start asking grounded questions, generating summaries, and creating quizzes."
        />
      ) : (
        <div className="space-y-3">
          {docs.map((doc) => (
            <Card key={doc.id} className="p-4 sm:p-5">
              <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div className="flex min-w-0 items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{doc.filename}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {doc.page_count} pages · {formatBytes(doc.size_bytes)}
                      {doc.char_count > 0 ? ` · ${doc.char_count.toLocaleString()} chars` : ''} ·{' '}
                      {formatDateTime(doc.created_at)}
                    </p>
                    <div className="mt-2">
                      {doc.status === 'ready' && (
                        <Badge tone="success">
                          <CheckCircle2 className="h-3 w-3" /> Ready
                        </Badge>
                      )}
                      {doc.status === 'processing' && (
                        <Badge tone="accent">
                          <Spinner className="h-3 w-3" /> Processing
                        </Badge>
                      )}
                      {doc.status === 'failed' && (
                        <Badge tone="danger">
                          <AlertCircle className="h-3 w-3" /> Failed
                        </Badge>
                      )}
                    </div>
                    {doc.status === 'failed' && doc.error && (
                      <p className="mt-1.5 text-xs text-rose-400">{doc.error}</p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="ghost" size="sm" onClick={() => void openPreview(doc)}>
                    <Eye className="h-3.5 w-3.5" /> Preview
                  </Button>
                  {doc.status === 'ready' && (
                    <>
                      <Link to={`/chat?doc=${doc.id}`}>
                        <Button variant="ghost" size="sm">
                          <MessageSquare className="h-3.5 w-3.5" /> Chat
                        </Button>
                      </Link>
                      <Link to={`/summaries?doc=${doc.id}`}>
                        <Button variant="ghost" size="sm">
                          <Sparkles className="h-3.5 w-3.5" /> Summary
                        </Button>
                      </Link>
                      <Link to={`/quiz?doc=${doc.id}`}>
                        <Button variant="ghost" size="sm">
                          <ClipboardList className="h-3.5 w-3.5" /> Quiz
                        </Button>
                      </Link>
                    </>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete ${doc.filename}`}
                    className="text-rose-400 hover:bg-rose-500/10 hover:text-rose-300"
                    onClick={() => setDeleteTarget(doc)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Preview Modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <Card className="flex h-[85vh] w-full max-w-4xl flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-5 py-3">
              <p className="truncate text-sm font-semibold text-ink">{previewDoc.filename}</p>
              <button
                type="button"
                aria-label="Close preview"
                onClick={closePreview}
                className="rounded-lg p-1.5 text-muted hover:bg-elevated hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-1 items-center justify-center bg-canvas">
              {previewLoading ? (
                <Spinner className="h-6 w-6 text-accent" />
              ) : previewUrl ? (
                <iframe src={previewUrl} title={previewDoc.filename} className="h-full w-full" />
              ) : null}
            </div>
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete document?"
        description={`This will permanently remove "${deleteTarget?.filename ?? ''}" along with its indexed chunks, chat history, summaries, and quizzes.`}
        confirmLabel="Delete"
        danger
        loading={deleting}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
