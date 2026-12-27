import { describe, expect, it } from 'vitest';

import type { ReadmeOptions } from './sanitize-readme.ts';
import { findSection, sanitizeReadme, SECTION_ATTRIBUTE } from './sanitize-readme.ts';

function sanitize(html: string, options: Partial<ReadmeOptions> & { path?: string } = {}): HTMLElement {
  const { path = 'README.md', ...rest } = options;
  const container = document.createElement('div');
  container.append(
    sanitizeReadme(`<div id="readme" data-path="${path}"><article>${html}</article></div>`, {
      fullName: 'owner/name',
      colorScheme: 'light',
      ...rest,
    })
  );
  return container;
}

const hrefOf = (html: string, path?: string) => sanitize(html, { path }).querySelector('a')?.getAttribute('href');
const srcOf = (html: string, path?: string) => sanitize(html, { path }).querySelector('img')?.getAttribute('src');

describe('sanitizeReadme', () => {
  it.each([
    '<script>alert(1)</script>',
    '<img src="x.png" onerror="alert(1)">',
    '<svg onload="alert(1)"><script>alert(1)</script></svg>',
    '<a href="javascript:alert(1)">x</a>',
    '<a href=" jAvAsCrIpT:alert(1)">x</a>',
    '<a href="data:text/html,<script>alert(1)</script>">x</a>',
    '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
    '<object data="javascript:alert(1)"></object>',
    '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)></style></mglyph></table></mtext></math>',
  ])('leaves nothing to run in %s', (html) => {
    const container = sanitize(html);
    expect(container.querySelector('script, svg, math, iframe, object, embed, style')).toBeNull();
    for (const element of container.querySelectorAll('*')) {
      for (const { name, value } of element.attributes) {
        expect(name).not.toMatch(/^on/);
        expect(value).not.toMatch(/^\s*(javascript|data:text)/i);
      }
    }
  });

  it('removes what could restyle, cover or impersonate the app', () => {
    const container = sanitize(`
      <style>body { display: none }</style><link rel="stylesheet" href="https://evil.example/x.css">
      <base href="https://evil.example/">
      <div style="position: fixed; inset: 0" class="app" id="root" data-section="x">text</div>
      <form action="https://evil.example"><input name="password"><button>Send</button></form>`);

    expect(container.querySelector('style, link, base, form, input, button')).toBeNull();
    expect(container.querySelector('[style], [class], [id], [data-section]')).toBeNull();
    expect(container.textContent).toContain('text');
  });

  it('resolves relative links against the repository', () => {
    expect(hrefOf('<a href="docs/a.md">x</a>')).toBe('https://github.com/owner/name/blob/HEAD/docs/a.md');
    expect(hrefOf('<a href="a.md">x</a>', 'docs/README.md')).toBe('https://github.com/owner/name/blob/HEAD/docs/a.md');
    expect(hrefOf('<a href="/a.md">x</a>', 'docs/README.md')).toBe('https://github.com/owner/name/blob/HEAD/a.md');
    expect(hrefOf('<a href="../../issues">x</a>')).toBe('https://github.com/owner/name/issues');
    expect(hrefOf('<a href="//example.com/a">x</a>')).toBe('https://example.com/a');
  });

  it('resolves relative images against the raw content of the repository', () => {
    expect(srcOf('<img src="a.png">')).toBe('https://raw.githubusercontent.com/owner/name/HEAD/a.png');
    expect(srcOf('<img src="./a.png">', '.github/README.md')).toBe(
      'https://raw.githubusercontent.com/owner/name/HEAD/.github/a.png'
    );
    expect(srcOf('<img src="https://example.com/a.png">')).toBe('https://example.com/a.png');
  });

  it('opens links in a new tab without giving access to the app', () => {
    const link = sanitize('<a href="https://example.com" target="_self" rel="opener">x</a>').querySelector('a');
    expect(link?.target).toBe('_blank');
    expect(link?.rel).toBe('noopener noreferrer');
  });

  it.each([
    ['#Install', '<a id="user-content-install" href="#install"><svg></svg></a>'],
    ['#MyAnchor', '<a name="user-content-MyAnchor"></a>'],
  ])('lets the section link %s find its target', (href, target) => {
    const container = sanitize(`<a href="${href}">Link</a><h2>Title</h2>${target}`);
    const section = container.querySelector('a')?.getAttribute(SECTION_ATTRIBUTE) ?? '';
    const found = findSection(container, section);
    expect(found).toBe(container.querySelectorAll('a')[1]);
    expect(found?.hasAttribute('href')).toBe(false);
  });

  it('survives malformed urls', () => {
    expect(hrefOf('<a href="https://[">x</a>')).toBeNull();
    expect(srcOf('<img src="https://[">')).toBeUndefined();
  });

  it('picks the image of the color scheme of the app', () => {
    const picture = `<picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://example.com/dark.png 1x">
      <img src="https://example.com/light.png"></picture>`;
    const src = (colorScheme: 'light' | 'dark') =>
      sanitize(picture, { colorScheme }).querySelector('img')?.getAttribute('src');
    expect(src('dark')).toBe('https://example.com/dark.png');
    expect(src('light')).toBe('https://example.com/light.png');
  });

  it('keeps task lists read-only', () => {
    const input = sanitize('<li><input type="checkbox" checked> Done</li>').querySelector('input');
    expect(input).toMatchObject({ disabled: true, checked: true });
  });
});
