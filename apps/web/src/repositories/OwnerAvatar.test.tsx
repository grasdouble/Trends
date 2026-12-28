import { act } from 'react';
import type { Root } from 'react-dom/client';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ownerAvatarUrl } from './owner-avatar-url.ts';
import { OwnerAvatar } from './OwnerAvatar.tsx';

describe('ownerAvatarUrl', () => {
  it('derives the avatar of the owner from the full name', () => {
    expect(ownerAvatarUrl('grasdouble/trends')).toBe('https://github.com/grasdouble.png?size=80');
  });
});

describe('OwnerAvatar', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const render = (fullName: string) => {
    act(() => {
      root.render(<OwnerAvatar fullName={fullName} />);
    });
  };

  it('shows a decorative image that does not leak the referrer', () => {
    render('torvalds/linux');
    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe('https://github.com/torvalds.png?size=80');
    expect(img?.getAttribute('alt')).toBe('');
    expect(img?.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(img?.getAttribute('loading')).toBe('lazy');
  });

  it('shows a placeholder of the same box when the image fails', () => {
    render('gone/repo');
    act(() => {
      container.querySelector('img')?.dispatchEvent(new Event('error'));
    });
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('span[aria-hidden="true"]')).not.toBeNull();
  });

  it('tries the image again for another repository after a failure', () => {
    render('gone/repo');
    act(() => {
      container.querySelector('img')?.dispatchEvent(new Event('error'));
    });
    render('torvalds/linux');
    expect(container.querySelector('img')?.getAttribute('src')).toBe('https://github.com/torvalds.png?size=80');
  });
});
