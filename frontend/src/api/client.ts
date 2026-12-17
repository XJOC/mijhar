export const API_BASE = '/api/v1';

export class ApiError extends Error {
  readonly status: number;
  /** The stable `code` from the error body, or null when the body has none (e.g. a proxy error page). */
  readonly code: string | null;
  /** Seconds from a `Retry-After` header (429 `too_many_attempts`), or null when the response has none. */
  readonly retryAfterSeconds: number | null;

  constructor(status: number, code: string | null, retryAfterSeconds: number | null = null) {
    super(`request failed with status ${String(status)}${code === null ? '' : ` (${code})`}`);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** Only the seconds form of the header; an HTTP date or a junk value reads as absent. */
function readRetryAfter(response: Response): number | null {
  const value = response.headers.get('Retry-After');
  return value !== null && /^\d+$/.test(value.trim()) ? Number(value.trim()) : null;
}

async function readErrorCode(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.json();
    if (typeof body === 'object' && body !== null && 'code' in body && typeof body.code === 'string') {
      return body.code;
    }
  } catch {
    // A body that is not JSON carries no code; the status alone still describes the failure.
  }
  return null;
}

async function request(path: string, init: RequestInit): Promise<Response> {
  const response = await fetch(`${API_BASE}${path}`, { ...init, credentials: 'same-origin' });
  if (!response.ok) {
    throw new ApiError(response.status, await readErrorCode(response), readRetryAfter(response));
  }
  return response;
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await request(path, {
    headers: { Accept: 'application/json' },
    signal: signal ?? null,
  });
  return (await response.json()) as T;
}

type MutationMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** For requests that change state. Resolves to null when the server replies without a body. */
export async function apiSend<T>(method: MutationMethod, path: string, body?: unknown): Promise<T | null> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const response = await request(path, {
    method,
    headers,
    body: body === undefined ? null : JSON.stringify(body),
  });
  const text = await response.text();
  return text === '' ? null : (JSON.parse(text) as T);
}

/** A PUT whose body is the file itself; the server tells its type from the first bytes. */
export async function apiUpload<T>(path: string, file: Blob): Promise<T> {
  const response = await request(path, {
    method: 'PUT',
    headers: { Accept: 'application/json', 'Content-Type': file.type === '' ? 'application/octet-stream' : file.type },
    body: file,
  });
  return (await response.json()) as T;
}

/** A POST that reads data and replies with JSON, cancelled through `signal` like `apiGet`. */
export async function apiPost<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const response = await request(path, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: signal ?? null,
  });
  return (await response.json()) as T;
}

/** A POST whose reply is a file: the body as a Blob, and the headers that describe it. */
export async function apiDownload(path: string, body: unknown, signal?: AbortSignal): Promise<{ blob: Blob; headers: Headers }> {
  const response = await request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: signal ?? null,
  });
  return { blob: await response.blob(), headers: response.headers };
}

/** A GET whose reply headers matter too, such as `X-Has-Next` on a page of table rows. */
export async function apiGetWithHeaders<T>(path: string, signal?: AbortSignal): Promise<{ body: T; headers: Headers }> {
  const response = await request(path, {
    headers: { Accept: 'application/json' },
    signal: signal ?? null,
  });
  return { body: (await response.json()) as T, headers: response.headers };
}

/** A GET whose reply is a file: the body as a Blob, and the headers that describe it. */
export async function apiGetFile(path: string, signal?: AbortSignal): Promise<{ blob: Blob; headers: Headers }> {
  const response = await request(path, { signal: signal ?? null });
  return { blob: await response.blob(), headers: response.headers };
}
