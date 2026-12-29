import { expect, it } from 'vitest';

import { isWebUrl } from './website.ts';

it.each(['https://example.com', 'http://example.com/path?q=1', 'HTTPS://EXAMPLE.COM'])('accepts %s', (url) => {
  expect(isWebUrl(url)).toBe(true);
});

it.each([
  'javascript:alert(1)//https://example.com',
  'data:text/html,https://example.com',
  'ftp://example.com',
  'example.com',
  '//example.com',
  'https://',
  '',
])('rejects "%s"', (url) => {
  expect(isWebUrl(url)).toBe(false);
});
