export type ReadmeResult =
  | { status: 'ready'; html: string }
  | { status: 'none' }
  | { status: 'rate-limited'; resetAt: Date | null }
  | { status: 'offline' }
  | { status: 'error' };

/** Avoids spending the 60 requests per hour of the unauthenticated API on a README already read. */
const cache = new Map<string, ReadmeResult>();

/** Rejects only when aborted. */
export async function fetchReadme(fullName: string, signal: AbortSignal): Promise<ReadmeResult> {
  const cached = cache.get(fullName);
  if (cached) return cached;
  const result = await requestReadme(fullName, signal);
  if (result.status === 'ready' || result.status === 'none') cache.set(fullName, result);
  return result;
}

async function requestReadme(fullName: string, signal: AbortSignal): Promise<ReadmeResult> {
  const path = fullName.split('/').map(encodeURIComponent).join('/');
  try {
    const response = await fetch(`https://api.github.com/repos/${path}/readme`, {
      headers: { Accept: 'application/vnd.github.html+json' },
      signal,
    });
    if (response.ok) return { status: 'ready', html: await response.text() };
    if (response.status === 404) return { status: 'none' };
    if (isRateLimited(response)) return { status: 'rate-limited', resetAt: getResetDate(response.headers) };
    return { status: 'error' };
  } catch {
    signal.throwIfAborted();
    return { status: 'offline' };
  }
}

function isRateLimited({ status, headers }: Response): boolean {
  return (
    status === 429 || (status === 403 && (headers.get('x-ratelimit-remaining') === '0' || headers.has('retry-after')))
  );
}

function getResetDate(headers: Headers): Date | null {
  const retryAfter = Number(headers.get('retry-after'));
  if (retryAfter > 0) return new Date(Date.now() + retryAfter * 1000);
  const reset = Number(headers.get('x-ratelimit-reset'));
  return reset > 0 ? new Date(reset * 1000) : null;
}
