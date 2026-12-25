import { auth } from './firebase';
import type { ServerStatus } from '../types';

export class ApiError extends Error {
  status: number;
  requiresPaidKey?: boolean;

  constructor(message: string, status: number, requiresPaidKey?: boolean) {
    super(message);
    this.status = status;
    this.requiresPaidKey = requiresPaidKey;
  }
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new ApiError('Please sign in with Google to use live studio APIs.', 401);
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
  };
}

export async function apiFetch<T>(
  path: string,
  options: { method?: string; body?: unknown; skipAuth?: boolean } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (!options.skipAuth) {
    Object.assign(headers, await getAuthHeaders());
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, {
    method: options.method || (options.body !== undefined ? 'POST' : 'GET'),
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON response
  }

  if (!res.ok) {
    const message = typeof data.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new ApiError(message, res.status, Boolean(data.requiresPaidKey));
  }

  return data as T;
}

export async function uploadProjectFile(
  projectId: string,
  file: File
): Promise<{
  url?: string;
  filename?: string;
  mimeType?: string;
  sizeBytes?: number;
  originalName?: string;
  kind?: string;
  text?: string;
}> {
  const headers = await getAuthHeaders();
  const form = new FormData();
  form.append('file', file);

  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/upload`, {
    method: 'POST',
    headers,
    body: form,
  });

  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(typeof data.error === 'string' ? data.error : 'Upload failed.', res.status);
  }
  return data as {
    url?: string;
    filename?: string;
    mimeType?: string;
    sizeBytes?: number;
    originalName?: string;
    kind?: string;
    text?: string;
  };
}

export async function fetchServerStatus(): Promise<ServerStatus> {
  return apiFetch<ServerStatus>('/api/status', { skipAuth: true });
}
