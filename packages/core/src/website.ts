/** False for what must not become a link, such as `javascript:` or an address without a scheme. */
export function isWebUrl(url: string): boolean {
  return /^https?:\/\/[^/]/i.test(url);
}
