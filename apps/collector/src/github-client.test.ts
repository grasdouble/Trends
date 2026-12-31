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
  const deadline = (nowSeconds + 3600) * 1000;
  return { fetch, sleep, github: new GitHubClient({ token: 'token', deadline, fetch, sleep }) };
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

  it('waits for the hourly budget when asked to, but not past the deadline', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const exhausted = (seconds: number) =>
      new Response('', {
        status: 403,
        headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(nowSeconds + seconds) },
      });
    const patient = setup(exhausted(3000), ok());
    await expect(patient.github.get('/x', { waitForReset: true })).resolves.toEqual({ done: true });
    expect(patient.sleep.mock.calls).toEqual([[3_001_000]]);
    info.mockRestore();

    vi.setSystemTime(nowSeconds * 1000);
    const late = setup(exhausted(3600));
    await expect(late.github.get('/x', { waitForReset: true })).rejects.toThrow(RateLimitError);
    expect(late.sleep).not.toHaveBeenCalled();
  });

  it('tells the hourly budget left, whatever the one of the search', async () => {
    const answer = (resource: string, limit: number, remaining: number) =>
      Response.json([], {
        headers: {
          'x-ratelimit-resource': resource,
          'x-ratelimit-limit': String(limit),
          'x-ratelimit-remaining': String(remaining),
        },
      });
    const { github } = setup(answer('core', 1000, 998), answer('search', 30, 29));
    await github.get('/x');
    await github.get('/search/repositories');
    expect(github.hourlyBudget).toEqual({ limit: 1000, remaining: 998 });
  });

  it('sends nothing after the deadline', async () => {
    const { github, fetch } = setup(ok());
    vi.setSystemTime((nowSeconds + 3600) * 1000);
    await expect(github.get('/x')).rejects.toThrow(RateLimitError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('retries server and network errors but not client errors', async () => {
    const flaky = setup(new Response('', { status: 502 }), new TypeError('network'), ok());
    await expect(flaky.github.get('/x')).resolves.toEqual({ done: true });

    const forbidden = setup(new Response('Repository access blocked', { status: 403 }));
    await expect(forbidden.github.get('/x')).rejects.toThrow('HTTP 403');
    expect(forbidden.fetch).toHaveBeenCalledTimes(1);
  });
});
