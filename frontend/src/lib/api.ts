const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') ?? '';
const TOKEN_KEY = 'docai_token';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

type UnauthorizedHandler = () => void;
let onUnauthorized: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  onUnauthorized = handler;
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export interface AuthConfig {
  email_enabled: boolean;
  email_verification_required: boolean;
  max_upload_mb: number;
  max_pdf_pages: number;
  max_docs_per_user: number;
}

export interface User {
  id: number;
  email: string;
  full_name: string;
  email_verified: boolean;
  created_at: string;
}

export interface AuthToken {
  access_token: string;
  token_type: string;
  user: User;
}

export interface Usage {
  documents_used: number;
  documents_limit: number;
  storage_bytes: number;
  max_upload_mb: number;
  max_pdf_pages: number;
  summaries_count: number;
  quizzes_count: number;
  attempts_count: number;
  chat_questions_count: number;
}

export interface DocumentItem {
  id: number;
  filename: string;
  size_bytes: number;
  page_count: number;
  char_count: number;
  status: 'processing' | 'ready' | 'failed' | string;
  error: string | null;
  created_at: string;
  chunk_count: number;
  has_summary: boolean;
  chat_count: number;
  quiz_count: number;
}

export interface Citation {
  chunk_id: number;
  page_start: number;
  page_end: number;
  snippet: string;
  score: number;
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant' | string;
  content: string;
  sources: Citation[];
  created_at: string;
  found: boolean | null;
}

export interface ChatAskResponse {
  user_message: ChatMessage;
  assistant_message: ChatMessage;
  found: boolean;
}

export interface TechnicalTerm {
  term: string;
  definition: string;
}

export interface SummaryItem {
  id: number;
  document_id: number;
  document_filename: string;
  executive_summary: string;
  detailed_summary: string;
  key_points: string[];
  topics: string[];
  technical_terms: TechnicalTerm[];
  sections_summarised: number;
  partial: boolean;
  created_at: string;
}

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface QuestionPublic {
  id: number;
  position: number;
  text: string;
  options: string[];
}

export interface QuizSummary {
  id: number;
  document_id: number;
  document_filename: string;
  title: string;
  difficulty: Difficulty | string;
  question_count: number;
  attempt_count: number;
  best_score_percent: number | null;
  created_at: string;
}

export interface QuizDetail {
  id: number;
  document_id: number;
  document_filename: string;
  title: string;
  difficulty: Difficulty | string;
  created_at: string;
  questions: QuestionPublic[];
}

export interface AttemptQuestionResult {
  question_id: number;
  position: number;
  text: string;
  options: string[];
  selected_index: number | null;
  correct_index: number;
  is_correct: boolean;
  explanation: string;
}

export interface QuizAttemptSummary {
  id: number;
  quiz_id: number;
  quiz_title: string;
  document_id: number;
  document_filename: string;
  difficulty: Difficulty | string;
  score: number;
  total: number;
  percentage: number;
  created_at: string;
}

export interface QuizAttemptDetail extends QuizAttemptSummary {
  results: AttemptQuestionResult[];
}

export interface ActivityEvent {
  id: number;
  type: string;
  title: string;
  detail: string;
  document_id: number | null;
  quiz_id: number | null;
  created_at: string;
}

export interface ActivityPage {
  items: ActivityEvent[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface RecentScore {
  attempt_id: number;
  quiz_title: string;
  percentage: number;
  score: number;
  total: number;
  created_at: string;
}

export interface DashboardData {
  documents_count: number;
  ready_documents_count: number;
  summaries_count: number;
  conversations_count: number;
  questions_asked_count: number;
  quizzes_count: number;
  attempts_count: number;
  average_score: number | null;
  best_score: number | null;
  recent_scores: RecentScore[];
  recent_activity: ActivityEvent[];
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  auth?: boolean;
  signal?: AbortSignal;
}

export async function request<T>(
  path: string,
  { method = 'GET', body, auth = true, signal }: RequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const token = auth ? getStoredToken() : null;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      signal,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Unable to reach the server. Please check your connection and try again.');
  }

  if (res.status === 204) {
    return undefined as T;
  }

  let payload: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!res.ok) {
    if (res.status === 401 && auth && onUnauthorized) {
      onUnauthorized();
    }
    const detail =
      payload && typeof payload === 'object' && 'detail' in payload && typeof (payload as { detail: unknown }).detail === 'string'
        ? (payload as { detail: string }).detail
        : `Request failed (${res.status}).`;
    throw new ApiError(res.status, detail);
  }

  return payload as T;
}

export function uploadDocumentWithProgress(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<DocumentItem> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${BASE}/api/documents`);
    const token = getStoredToken();
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };

    xhr.onload = () => {
      let data: unknown = null;
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data as DocumentItem);
        return;
      }
      if (xhr.status === 401 && onUnauthorized) {
        onUnauthorized();
      }
      const detail =
        data && typeof data === 'object' && 'detail' in data && typeof (data as { detail: unknown }).detail === 'string'
          ? (data as { detail: string }).detail
          : `Upload failed (${xhr.status}).`;
      reject(new ApiError(xhr.status, detail));
    };

    xhr.onerror = () => {
      reject(new ApiError(0, 'Unable to reach the server while uploading.'));
    };

    const form = new FormData();
    form.append('file', file);
    xhr.send(form);
  });
}

export async function fetchDocumentBlob(docId: number): Promise<string> {
  const token = getStoredToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${BASE}/api/documents/${docId}/file`, { headers });
  if (!res.ok) {
    if (res.status === 401 && onUnauthorized) {
      onUnauthorized();
    }
    throw new ApiError(res.status, 'Could not load PDF preview.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export const api = {
  auth: {
    config: () => request<AuthConfig>('/api/auth/config', { auth: false }),
    register: (full_name: string, email: string, password: string) =>
      request<AuthToken>('/api/auth/register', { method: 'POST', body: { full_name, email, password }, auth: false }),
    login: (email: string, password: string) =>
      request<AuthToken>('/api/auth/login', { method: 'POST', body: { email, password }, auth: false }),
    logout: () => request<{ message: string }>('/api/auth/logout', { method: 'POST' }),
    me: () => request<User>('/api/auth/me'),
    updateMe: (full_name: string) => request<User>('/api/auth/me', { method: 'PATCH', body: { full_name } }),
    usage: () => request<Usage>('/api/auth/usage'),
    changePassword: (current_password: string, new_password: string) =>
      request<AuthToken>('/api/auth/change-password', {
        method: 'POST',
        body: { current_password, new_password },
      }),
    verifyEmail: (token: string) =>
      request<{ message: string }>('/api/auth/verify-email', { method: 'POST', body: { token }, auth: false }),
    resendVerification: () => request<{ message: string }>('/api/auth/resend-verification', { method: 'POST' }),
    forgotPassword: (email: string) =>
      request<{ message: string }>('/api/auth/forgot-password', { method: 'POST', body: { email }, auth: false }),
    resetPassword: (token: string, new_password: string) =>
      request<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: { token, new_password },
        auth: false,
      }),
  },
  documents: {
    list: () => request<DocumentItem[]>('/api/documents'),
    get: (id: number) => request<DocumentItem>(`/api/documents/${id}`),
    delete: (id: number) => request<void>(`/api/documents/${id}`, { method: 'DELETE' }),
    upload: uploadDocumentWithProgress,
    previewUrl: fetchDocumentBlob,
    latestSummary: (id: number) => request<SummaryItem | null>(`/api/documents/${id}/summary`),
    generateSummary: (id: number, regenerate = false) =>
      request<SummaryItem>(`/api/documents/${id}/summary`, { method: 'POST', body: { regenerate } }),
    summaries: (id: number) => request<SummaryItem[]>(`/api/documents/${id}/summaries`),
    chatHistory: (id: number) => request<ChatMessage[]>(`/api/documents/${id}/chat`),
    askChat: (id: number, question: string) =>
      request<ChatAskResponse>(`/api/documents/${id}/chat`, { method: 'POST', body: { question } }),
    clearChat: (id: number) => request<void>(`/api/documents/${id}/chat`, { method: 'DELETE' }),
    createQuiz: (id: number, num_questions: number, difficulty: Difficulty) =>
      request<QuizDetail>(`/api/documents/${id}/quizzes`, {
        method: 'POST',
        body: { num_questions, difficulty },
      }),
  },
  quizzes: {
    list: () => request<QuizSummary[]>('/api/quizzes'),
    get: (id: number) => request<QuizDetail>(`/api/quizzes/${id}`),
    delete: (id: number) => request<void>(`/api/quizzes/${id}`, { method: 'DELETE' }),
    submit: (id: number, answers: Array<{ question_id: number; selected_index: number | null }>) =>
      request<QuizAttemptDetail>(`/api/quizzes/${id}/submit`, { method: 'POST', body: { answers } }),
    attemptsForQuiz: (id: number) => request<QuizAttemptSummary[]>(`/api/quizzes/${id}/attempts`),
    allAttempts: () => request<QuizAttemptSummary[]>('/api/attempts'),
    attemptDetail: (id: number) => request<QuizAttemptDetail>(`/api/attempts/${id}`),
  },
  dashboard: {
    get: () => request<DashboardData>('/api/dashboard'),
    activity: (category = 'all', page = 1, pageSize = 20) =>
      request<ActivityPage>(
        `/api/activity?category=${encodeURIComponent(category)}&page=${page}&page_size=${pageSize}`,
      ),
    summaries: () => request<SummaryItem[]>('/api/summaries'),
  },
};
