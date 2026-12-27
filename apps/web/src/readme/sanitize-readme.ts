import DOMPurify from 'dompurify';

export type ReadmeOptions = {
  /** `owner/name` */
  fullName: string;
  /** Selects the images a README provides per color scheme. */
  colorScheme: 'light' | 'dark';
};

/** Links to a section of the README carry the id of their target here. */
export const SECTION_ATTRIBUTE = 'data-section';

// GitHub prefixes the ids of a README, which keeps them apart from the ids of the app.
const ID_PREFIX = 'user-content-';

const ALLOWED_TAGS = [
  ...['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'div', 'span', 'section', 'article', 'br', 'hr', 'blockquote'],
  ...['ul', 'ol', 'li', 'dl', 'dt', 'dd', 'details', 'summary', 'pre', 'code', 'kbd', 'samp', 'var', 'tt'],
  ...['a', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del', 'ins', 'mark', 'small', 'sub', 'sup', 'q', 'abbr'],
  ...['table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'img', 'picture', 'source', 'input'],
  ...['ruby', 'rt', 'rp', 'figure', 'figcaption'],
];

const ALLOWED_ATTR = [
  ...['href', 'src', 'srcset', 'media', 'alt', 'title', 'width', 'height', 'align', 'dir', 'lang', 'id', 'name'],
  ...['class', 'colspan', 'rowspan', 'start', 'reversed', 'value', 'open', 'type', 'checked'],
];

/**
 * Turns the untrusted HTML of a README into inert nodes: no script, style, form or embedded page,
 * no class or id of the app, and urls resolved against the repository.
 */
export function sanitizeReadme(html: string, { fullName, colorScheme }: ReadmeOptions): DocumentFragment {
  const fragment = DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    RETURN_DOM_FRAGMENT: true,
  });
  if (!fragment) return document.createDocumentFragment();
  const directory = getReadmeDirectory(html);

  fragment.querySelectorAll('.js-render-enrichment-loader').forEach((loader) => loader.remove());
  fragment.querySelectorAll('picture').forEach((picture) => flattenPicture(picture, colorScheme));
  fragment.querySelectorAll('source').forEach((source) => source.remove());
  fragment.querySelectorAll('input').forEach(disableTaskCheckbox);
  fragment.querySelectorAll('img').forEach((image) => resolveImage(image, fullName, directory));
  fragment.querySelectorAll('a').forEach((link) => resolveLink(link, fullName, directory));
  fragment.querySelectorAll('*').forEach((element) => {
    element.removeAttribute('class');
    for (const attribute of ['id', 'name']) {
      if (!element.getAttribute(attribute)?.startsWith(ID_PREFIX)) element.removeAttribute(attribute);
    }
  });
  return fragment;
}

/** Relative urls start from the directory of the README, which can be `docs/` or `.github/`. */
function getReadmeDirectory(html: string): string {
  const path = new DOMParser().parseFromString(html, 'text/html').getElementById('readme')?.getAttribute('data-path');
  return path?.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : '';
}

function resolveUrl(url: string, root: string, directory: string): URL | null {
  // A leading slash means the root of the repository, except in `//host`.
  const isFromRoot = url.startsWith('/') && !url.startsWith('//');
  return isFromRoot ? parseUrl(url.slice(1), root) : parseUrl(url, root + directory);
}

/** `URL.parse` does not exist before Safari 18. */
function parseUrl(url: string, base?: string): URL | null {
  try {
    return new URL(url, base);
  } catch {
    return null;
  }
}

/** Keeps the image meant for the color mode of the app, which can differ from the one of the system. */
function flattenPicture(picture: HTMLPictureElement, colorScheme: ReadmeOptions['colorScheme']) {
  const image = picture.querySelector('img');
  if (!image) return picture.remove();
  const source = [...picture.querySelectorAll('source')].find((candidate) =>
    candidate.getAttribute('media')?.replaceAll(' ', '').includes(`prefers-color-scheme:${colorScheme}`)
  );
  const url = source?.getAttribute('srcset')?.trim().split(/\s/)[0];
  if (url) image.setAttribute('src', url);
  picture.replaceWith(image);
}

function disableTaskCheckbox(input: HTMLInputElement) {
  if (input.getAttribute('type') === 'checkbox') input.disabled = true;
  else input.remove();
}

function resolveImage(image: HTMLImageElement, fullName: string, directory: string) {
  image.removeAttribute('srcset');
  const src = image.getAttribute('src') ?? '';
  const url = resolveUrl(src, `https://raw.githubusercontent.com/${fullName}/HEAD/`, directory);
  if (url?.protocol !== 'https:' && url?.protocol !== 'data:') return image.remove();
  image.setAttribute('src', url.href);
  image.setAttribute('loading', 'lazy');
  image.setAttribute('referrerpolicy', 'no-referrer');
}

function resolveLink(link: HTMLAnchorElement, fullName: string, directory: string) {
  const href = link.getAttribute('href');
  if (href === null) return;
  const isSection = href.startsWith('#');
  const url = isSection
    ? parseUrl(`https://github.com/${fullName}${href}`)
    : resolveUrl(href, `https://github.com/${fullName}/blob/HEAD/`, directory);
  const isEmpty = link.textContent.trim() === '' && !link.querySelector('img');
  // An empty link is the permalink icon of a heading: only its id is useful, as the target of a section link.
  if (isEmpty || !url || !['https:', 'http:', 'mailto:'].includes(url.protocol)) return link.removeAttribute('href');
  link.setAttribute('href', url.href);
  link.setAttribute('target', '_blank');
  link.setAttribute('rel', 'noopener noreferrer');
  if (isSection) link.setAttribute(SECTION_ATTRIBUTE, ID_PREFIX + decodeSection(href.slice(1)));
}

/** GitHub lowercases the ids of headings, but not the anchors written by hand. */
export function findSection(container: Element, section: string): Element | null {
  const targets = [...container.querySelectorAll('[id], [name]')];
  for (const id of [section, section.toLowerCase()]) {
    const target = targets.find((element) => element.id === id || element.getAttribute('name') === id);
    if (target) return target;
  }
  return null;
}

function decodeSection(section: string): string {
  try {
    return decodeURIComponent(section);
  } catch {
    return section;
  }
}
