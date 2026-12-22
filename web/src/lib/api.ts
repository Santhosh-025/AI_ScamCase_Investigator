import type {
  CaseDetailDTO,
  CaseStatus,
  CaseSummaryDTO,
  EvidenceItemDTO,
  EvidenceType,
  PublicUser,
  UrlCheckDTO,
  UrlCheckFindings,
} from '@scamcase/shared';

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api'
).replace(/\/$/, '');

const TOKEN_STORAGE_KEY = 'scamcase_auth_token';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get('content-type') || '';
  const payload = contentType.includes('application/json')
    ? await res.json()
    : await res.text();

  if (!res.ok) {
    const errObj =
      typeof payload === 'object' && payload !== null && 'error' in payload
        ? (payload as { error: { code?: string; message?: string; details?: unknown } }).error
        : null;
    throw new ApiError(
      res.status,
      errObj?.code || 'REQUEST_FAILED',
      errObj?.message || `Request failed with status ${res.status}`,
      errObj?.details
    );
  }

  return payload as T;
}

export function getUploadAssetUrl(fileUrl: string): string {
  if (fileUrl.startsWith('http://') || fileUrl.startsWith('https://')) {
    return fileUrl;
  }
  const normalized = fileUrl.startsWith('/api/') ? fileUrl.slice(4) : fileUrl;
  return `${API_BASE}${normalized}`;
}

export const apiClient = {
  async health(): Promise<{
    ok: boolean;
    database: boolean;
    aiConfigured: boolean;
    aiProvider: string;
  }> {
    return request('/health');
  },

  async register(input: {
    name: string;
    email: string;
    password: string;
  }): Promise<{ user: PublicUser; token: string }> {
    const data = await request<{ user: PublicUser; token: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    setStoredToken(data.token);
    return data;
  },

  async login(input: {
    email: string;
    password: string;
  }): Promise<{ user: PublicUser; token: string }> {
    const data = await request<{ user: PublicUser; token: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    setStoredToken(data.token);
    return data;
  },

  async logout(): Promise<void> {
    await request('/auth/logout', { method: 'POST' }).catch(() => undefined);
    setStoredToken(null);
  },

  async me(): Promise<{ user: PublicUser }> {
    return request('/auth/me');
  },

  async listCases(includeArchived = false): Promise<{ cases: CaseSummaryDTO[] }> {
    return request(`/cases?includeArchived=${includeArchived}`);
  },

  async createCase(input: {
    title: string;
    description: string;
  }): Promise<{ case: CaseSummaryDTO }> {
    return request('/cases', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async getCase(caseId: string): Promise<{ case: CaseDetailDTO }> {
    return request(`/cases/${caseId}`);
  },

  async updateCase(
    caseId: string,
    patch: {
      title?: string;
      description?: string;
      status?: CaseStatus;
      isArchived?: boolean;
    }
  ): Promise<{ case: CaseSummaryDTO }> {
    return request(`/cases/${caseId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  async deleteCase(caseId: string): Promise<void> {
    return request(`/cases/${caseId}`, { method: 'DELETE' });
  },

  async addTextEvidence(
    caseId: string,
    input: {
      type: EvidenceType;
      rawContent: string;
      eventTimestamp?: string | null;
    }
  ): Promise<{ evidence: EvidenceItemDTO; urlChecks: UrlCheckDTO[] }> {
    return request(`/cases/${caseId}/evidence`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async uploadEvidenceFile(
    caseId: string,
    input: {
      file: File;
      type?: EvidenceType;
      captionText?: string;
      eventTimestamp?: string | null;
    }
  ): Promise<{ evidence: EvidenceItemDTO; urlChecks: UrlCheckDTO[] }> {
    const form = new FormData();
    form.append('file', input.file);
    if (input.type) form.append('type', input.type);
    if (input.captionText) form.append('captionText', input.captionText);
    if (input.eventTimestamp) form.append('eventTimestamp', input.eventTimestamp);

    return request(`/cases/${caseId}/evidence/upload`, {
      method: 'POST',
      body: form,
    });
  },

  async deleteEvidence(caseId: string, evidenceId: string): Promise<void> {
    return request(`/cases/${caseId}/evidence/${evidenceId}`, {
      method: 'DELETE',
    });
  },

  async runInvestigation(caseId: string): Promise<{ case: CaseDetailDTO }> {
    return request(`/cases/${caseId}/investigate`, {
      method: 'POST',
    });
  },

  async checkUrl(
    caseId: string,
    url: string,
    claimedBrands: string[] = []
  ): Promise<{ domain: string; isSuspicious: boolean; findings: UrlCheckFindings }> {
    return request(`/cases/${caseId}/url-check`, {
      method: 'POST',
      body: JSON.stringify({ url, claimedBrands }),
    });
  },

  async searchSimilarEvidence(
    caseId: string,
    query: string
  ): Promise<{
    matches: Array<{
      id: string;
      type: EvidenceType;
      extractedText: string | null;
      similarity: number;
    }>;
  }> {
    return request(`/cases/${caseId}/evidence/search`, {
      method: 'POST',
      body: JSON.stringify({ query, limit: 5 }),
    });
  },

  async downloadExport(
    caseId: string,
    format: 'pdf' | 'json' | 'markdown'
  ): Promise<{ blob: Blob; filename: string }> {
    const token = getStoredToken();
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);

    const res = await fetch(`${API_BASE}/cases/${caseId}/export?format=${format}`, {
      headers,
      credentials: 'include',
    });
    if (!res.ok) {
      throw new ApiError(res.status, 'EXPORT_FAILED', 'Failed to export case report.');
    }

    const disposition = res.headers.get('content-disposition') || '';
    const match = disposition.match(/filename="([^"]+)"/);
    const ext = format === 'markdown' ? 'md' : format;
    const filename = match?.[1] || `case-report.${ext}`;
    const blob = await res.blob();
    return { blob, filename };
  },
};
