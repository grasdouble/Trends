import { describe, expect, it, vi } from 'vitest';

import { fetchTrendingPage, parseTrendingPage } from './trending-page.ts';

// Trimmed from the real page: other links precede and follow the heading.
const article = (name: string) => `
<article class="Box-row">
  <a href="/login?return_to=%2Fowner%2Fname" rel="nofollow" class="btn">Star</a>
  <h2 class="h3 lh-condensed">
    <a data-hydro-click="{&quot;event_type&quot;:&quot;explore.click&quot;}" href="/${name}" class="Link"><svg></svg>
      <span class="text-normal">owner /</span> name</a>  </h2>
  <a href="/${name}/stargazers">1,234</a>
  <a href="/contributor/other"><img alt=""></a>
</article>`;

describe('parseTrendingPage', () => {
  it('reads the repository of each article, once', () => {
    const html = `<a href="/features/actions">x</a>${article('owner/name')}${article('Other-1/a.b_c')}${article('owner/name')}`;
    expect(parseTrendingPage(html)).toEqual(['owner/name', 'Other-1/a.b_c']);
  });

  it.each(['', '<html><body>Whoa there!</body></html>', '<article class="Box-row"><p>No heading</p></article>'])(
    'rejects a page without repositories: %j',
    (html) => {
      expect(() => parseTrendingPage(html)).toThrow('No repository found');
    }
  );
});

describe('fetchTrendingPage', () => {
  it('requests the default page once, even when it fails', async () => {
    const fetchPage = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 503 }));
    await expect(fetchTrendingPage(fetchPage)).rejects.toThrow('HTTP 503');
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(fetchPage.mock.calls[0]?.[0]).toBe('https://github.com/trending');
  });
});
