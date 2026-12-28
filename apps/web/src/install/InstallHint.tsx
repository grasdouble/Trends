import { useState } from 'react';

import { Alert, Button } from '@grasdouble/lufa_design-system';

import { routeHref } from '../routing.ts';
import { dismissInstallHint, isInstallHintDismissed } from '../storage/storage.ts';
import styles from './InstallHint.module.css';

function isInstalled(): boolean {
  // `navigator.standalone` is specific to iOS.
  return (
    matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true)
  );
}

function isIos(): boolean {
  // Safari on iPadOS presents itself as a Mac, but no Mac has a touch screen.
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1)
  );
}

/** Kept to a few lines: it sits above the trending repositories. */
export function InstallHint() {
  const [isVisible, setIsVisible] = useState(() => !isInstalled() && !isInstallHintDismissed());
  if (!isVisible) return null;

  return (
    <Alert role="note" aria-label="Install Trends" className={styles.hint}>
      <span className={styles.text}>
        {isIos()
          ? 'To install: Share, then “Add to Home Screen”. The app has its own storage: '
          : 'Install Trends from your browser menu. The app may have its own storage: '}
        export in <a href={routeHref('settings')}>Settings</a>, then import there.
      </span>
      <Button
        appearance="ghost"
        variant="neutral"
        iconLeft="x"
        aria-label="Dismiss the install hint"
        onClick={() => {
          dismissInstallHint();
          setIsVisible(false);
        }}
      />
    </Alert>
  );
}
