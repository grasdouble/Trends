import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GitHubClient, RateLimitError } from './github-client.ts';

const nowSeconds = Date.parse('2026-12-28T03:00:00Z') / 1000;
const ok = () => Response.json({ done: true });

function setup(...responses: (Response | Error)[]) {
  const fetch = vi.fn<typeof globalThis.fetch>();
  for (const response of responses) {
    if (response instanceof Error) fetch.mockRejectedValueOnce(response);
    else fetch.mockResolvedValueOnce(response);
  }
  const sleep = vi.fn((ms: number) => {
    vi.setSystemTime(Date.now() + ms);
    return Promise.resolve();
  });
  return { fetch, sleep, github: new GitHubClient({ token: 'token', fetch, sleep }) };
}

beforeEach(() => void vi.useFakeTimers({ now: nowSeconds * 1000 }));
afterEach(() => void vi.useRealTimers());

describe('GitHubClient', () => {
  it('waits for retry-after before trying again', async () => {
    const { github, sleep } = setup(new Response('', { status: 429, headers: { 'retry-after': '7' } }), ok());
    await expect(github.get('/x')).resolves.toEqual({ done: true });
    expect(sleep.mock.calls).toEqual([[7000]]);
  });

  it('waits for a close reset, such as the one of the search limit', async () => {
    const headers = { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(nowSeconds + 30) };
    const { github, sleep } = setup(new Response('', { status: 403, headers }), ok());
    await expect(github.get('/x')).resolves.toEqual({ done: true });
    expect(sleep.mock.calls).toEqual([[31_000]]);
  });

  it('gives up at once when the hourly budget is exhausted', async () => {
    const headers = { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(nowSeconds + 1800) };
    const { github, fetch } = setup(new Response('', { status: 403, headers }));
    await expect(github.get('/x')).rejects.toThrow(RateLimitError);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('retries server and network errors but not client errors', async () => {
    const flaky = setup(new Response('', { status: 502 }), new TypeError('network'), ok());
    await expect(flaky.github.get('/x')).resolves.toEqual({ done: true });

    const forbidden = setup(new Response('Repository access blocked', { status: 403 }));
    await expect(forbidden.github.get('/x')).rejects.toThrow('HTTP 403');
    expect(forbidden.fetch).toHaveBeenCalledTimes(1);
  });
});
