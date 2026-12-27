import { USER_AGENT } from './settings.ts';

const TRENDING_URL = 'https://github.com/trending';

/** Full names of the repositories listed on GitHub's trending page. Makes exactly one request, without retry. */
export async function fetchTrendingPage(fetchPage: typeof fetch = fetch): Promise<string[]> {
  const response = await fetchPage(TRENDING_URL, {
    headers: { 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} on ${TRENDING_URL}`);
  return parseTrendingPage(await response.text());
}

/** @throws when no repository is found, which means that the markup changed */
export function parseTrendingPage(html: string): string[] {
  const names = new Set<string>();
  // Each repository is an <article> whose heading links to `/owner/name`.
  for (const article of html.split('<article').slice(1)) {
    const name = /<h2\b.*?<a\b[^>]*?\shref="\/([\w.-]+\/[\w.-]+)"/s.exec(article)?.[1];
    if (name) names.add(name);
  }
  if (names.size === 0) throw new Error('No repository found in the trending page');
  return [...names];
}
