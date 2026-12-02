/**
 * Fetch wrapper for the backend. The browser only calls its own origin (`/api` is proxied by vite.config.ts).
 * Components never call this directly: component → hook → service → client.
 */
export type ApiIssue = { path: (string | number)[]; message: string };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly issues: ApiIssue[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type FastApiDetail = string | { loc: (string | number)[]; msg: string }[];
type ErrorBody = { detail?: FastApiDetail; message?: string | string[]; code?: string; issues?: ApiIssue[] };
type Query = Record<string, string | number | boolean | null | undefined>;
type RequestOptions = { query?: Query; body?: unknown; signal?: AbortSignal };

const UNREACHABLE = 'Could not reach the server. Check your connection and try again.';

function buildPath(path: string, query?: Query) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const search = params.toString();
  return `/api${path}${search ? `?${search}` : ''}`;
}

function toApiError(status: number, body: ErrorBody | null, fallback: string): ApiError {
  if (body) {
    if (typeof body.detail === 'string') return new ApiError(status, body.detail, body.code);
    if (Array.isArray(body.detail) && body.detail.length > 0) {
      // FastAPI 422: loc = ["body", "name"] → path ["name"]
      const issues = body.detail.map((d) => ({ path: d.loc.slice(1), message: d.msg }));
      return new ApiError(status, issues[0]!.message, 'VALIDATION_ERROR', issues);
    }
    if (body.message) {
      const message = Array.isArray(body.message) ? body.message.join('; ') : body.message;
      return new ApiError(status, message, body.code, body.issues ?? []);
    }
  }
  return new ApiError(status, fallback);
}

const readJson = (res: Response): Promise<unknown> =>
  res.headers.get('content-type')?.includes('application/json') ? res.json().catch(() => null) : Promise.resolve(null);

async function errorFromResponse(res: Response): Promise<ApiError> {
  const isJson = res.headers.get('content-type')?.includes('application/json');
  // A 5xx without JSON comes from the proxy: the backend itself is not answering.
  const fallback = res.status >= 500 ? (isJson ? 'Something went wrong. Try again.' : UNREACHABLE) : 'Request failed';
  return toApiError(res.status, (await readJson(res)) as ErrorBody | null, fallback);
}

async function send(method: string, path: string, options: RequestOptions, accept = 'application/json') {
  const isForm = options.body instanceof FormData;
  try {
    return await fetch(buildPath(path, options.query), {
      method,
      signal: options.signal,
      credentials: 'same-origin',
      headers: {
        Accept: accept,
        ...(options.body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body === undefined ? undefined : isForm ? (options.body as FormData) : JSON.stringify(options.body),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, UNREACHABLE);
  }
}

async function request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
  const res = await send(method, path, options);
  if (res.status === 204) return undefined as T;
  if (!res.ok) throw await errorFromResponse(res);
  return (await readJson(res)) as T;
}

/** One Server-Sent Event: its name (`event:`) and its JSON payload (`data:`). */
export type SseEvent = { event: string; data: unknown };

/** POST that answers with Server-Sent Events (EventSource can only GET). Yields each event as it arrives. */
async function* stream(path: string, body: unknown, signal?: AbortSignal): AsyncGenerator<SseEvent> {
  const res = await send('POST', path, { body, signal }, 'text/event-stream');
  if (!res.ok || !res.body) throw await errorFromResponse(res);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return;
      buffer += chunk.value.replace(/\r\n?/g, '\n');
      const blocks = buffer.split('\n\n'); // events end with a blank line; the last piece may be partial
      buffer = blocks.pop() ?? '';
      for (const block of blocks) {
        let event = 'message';
        const data: string[] = [];
        for (const line of block.split('\n')) {
          if (line.startsWith(':')) continue; // keep-alive comment
          const colon = line.indexOf(':');
          const field = colon === -1 ? line : line.slice(0, colon);
          const value = colon === -1 ? '' : line.slice(colon + 1).replace(/^ /, '');
          if (field === 'event') event = value;
          else if (field === 'data') data.push(value);
        }
        if (data.length) yield { event, data: JSON.parse(data.join('\n')) };
      }
    }
  } finally {
    void reader.cancel().catch(() => {}); // also runs when the caller stops early
  }
}

export const api = {
  get: <T>(path: string, query?: Query, signal?: AbortSignal) => request<T>('GET', path, { query, signal }),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, { body: body ?? {} }),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, { body }),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, { body }),
  delete: <T = void>(path: string) => request<T>('DELETE', path),
  upload: <T>(path: string, form: FormData) => request<T>('POST', path, { body: form }),
  stream,
};

export function errorMessage(error: unknown, fallback = 'Something went wrong. Try again.'): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404;
