import { notice } from './log.ts';
import { USER_AGENT } from './settings.ts';

const API_URL = 'https://api.github.com';
const MAX_ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 30_000;
/** Longest rate-limit pause unless told otherwise: enough for the search and secondary limits, not the hourly one. */
const MAX_PAUSE_MS = 120_000;
const DEFAULT_PAUSE_MS = 60_000;

/** The request or time budget is exhausted: further requests are pointless in this run. */
export class RateLimitError extends Error {
  override name = 'RateLimitError';
}

export type GraphQLResult<T> = {
  data?: T | null;
  errors?: { type?: string; message: string; path?: (string | number)[] }[];
};

type ClientOptions = {
  token: string;
  /** Unix time in milliseconds after which requests fail without being sent. */
  deadline?: number;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class GitHubClient {
  readonly #token: string;
  readonly #deadline: number;
  readonly #fetch: typeof fetch;
  readonly #sleep: (ms: number) => Promise<void>;
  /** Shared by concurrent requests, so that a rate limit met by one pauses them all. */
  #pausedUntil = 0;
  #hourlyBudget: { limit: number; remaining: number } | null = null;

  constructor({ token, deadline = Infinity, fetch = globalThis.fetch, sleep = wait }: ClientOptions) {
    this.#token = token;
    this.#deadline = deadline;
    this.#fetch = fetch;
    this.#sleep = sleep;
  }

  /** REST requests as of the latest response, `null` before the first one. The search has its own limit, left out. */
  get hourlyBudget() {
    return this.#hourlyBudget;
  }

  /**
   * `T` describes the documented response; it is not validated.
   * @param waitForReset whether to wait for the hourly budget when it is exhausted, unless that exceeds the deadline
   */
  async get<T>(path: string, { waitForReset = false } = {}): Promise<T> {
    return (await this.#send(path, { method: 'GET' }, waitForReset ? Infinity : MAX_PAUSE_MS)) as T;
  }

  /** Resolves with partial data and its errors when GitHub answers so. */
  async graphql<T>(query: string, variables: Record<string, unknown> = {}): Promise<GraphQLResult<T>> {
    const body = JSON.stringify({ query, variables });
    const result = (await this.#send('/graphql', { method: 'POST', body })) as GraphQLResult<T>;
    if (result.errors?.some(({ type }) => type === 'RATE_LIMITED'))
      throw new RateLimitError('GraphQL budget exhausted');
    if (!result.data) throw new Error(`GraphQL request failed: ${result.errors?.[0]?.message ?? 'no data'}`);
    return result;
  }

  async #send(path: string, init: RequestInit, maxPause = MAX_PAUSE_MS): Promise<unknown> {
    for (let attempt = 1; ; attempt++) {
      const pause = this.#pausedUntil - Date.now();
      if (pause > 0) await this.#sleep(pause);
      if (Date.now() >= this.#deadline) throw new RateLimitError(`Time budget exhausted before ${path}`);

      let failure: Error;
      try {
        const response = await this.#fetch(`${API_URL}${path}`, {
          ...init,
          headers: {
            accept: 'application/vnd.github+json',
            authorization: `Bearer ${this.#token}`,
            'user-agent': USER_AGENT,
            'x-github-api-version': '2022-11-28',
          },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        this.#readHourlyBudget(response.headers);
        if (response.ok) return await response.json();

        const body = await response.text();
        const delay = rateLimitDelay(response, body);
        if (delay !== null) {
          const resumeAt = Date.now() + delay;
          if (delay > maxPause || resumeAt >= this.#deadline || attempt === MAX_ATTEMPTS) {
            throw new RateLimitError(`Rate limit reached on ${path}, retry in ${Math.ceil(delay / 1000)} s`);
          }
          if (delay > MAX_PAUSE_MS && this.#pausedUntil < Date.now()) {
            notice(`Hourly request budget exhausted: waiting ${Math.ceil(delay / 60_000)} min`);
          }
          this.#pausedUntil = Math.max(this.#pausedUntil, resumeAt);
          continue;
        }
        failure = new Error(`HTTP ${response.status} on ${path}`);
        if (response.status < 500) attempt = MAX_ATTEMPTS;
      } catch (error) {
        if (error instanceof RateLimitError) throw error;
        failure = new Error(`Request to ${path} failed`, { cause: error });
      }
      if (attempt >= MAX_ATTEMPTS) throw failure;
      await this.#sleep(1000 * 2 ** attempt);
    }
  }

  #readHourlyBudget(headers: Headers): void {
    if (headers.get('x-ratelimit-resource') !== 'core') return;
    this.#hourlyBudget = {
      limit: Number(headers.get('x-ratelimit-limit')),
      remaining: Number(headers.get('x-ratelimit-remaining')),
    };
  }
}

/** Milliseconds to wait when a response reports a primary or secondary rate limit, `null` for any other failure. */
function rateLimitDelay({ status, headers }: Response, body: string): number | null {
  if (status !== 403 && status !== 429) return null;
  const retryAfter = headers.get('retry-after');
  if (retryAfter !== null) return Number(retryAfter) * 1000;
  if (headers.get('x-ratelimit-remaining') === '0') {
    return Math.max(0, Number(headers.get('x-ratelimit-reset')) * 1000 - Date.now()) + 1000;
  }
  return status === 429 || /rate limit/i.test(body) ? DEFAULT_PAUSE_MS : null;
}
