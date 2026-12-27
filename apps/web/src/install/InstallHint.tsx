import { useState } from 'react';

import { Alert, Button } from '@grasdouble/lufa_design-system';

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

/** Shown before setup, because an installed app can start with an empty storage. */
export function InstallHint() {
  const [isVisible, setIsVisible] = useState(() => !isInstalled() && !isInstallHintDismissed());
  if (!isVisible) return null;

  return (
    <Alert role="note" aria-label="Install Trends" className={styles.hint}>
      <strong>Want Trends on your Home Screen? Add it before you set it up.</strong>
      {isIos() ? (
        <>
          <ol className={styles.steps}>
            <li>In Safari, tap the Share button.</li>
            <li>Choose “Add to Home Screen”, then “Add”.</li>
            <li>Open Trends from the Home Screen and set it up there.</li>
          </ol>
          <span>
            The installed app has its own storage, separate from this Safari tab: what you choose here does not follow,
            unless you export it from the settings and import it in the app.
          </span>
        </>
      ) : (
        <span>
          Use “Install” or “Add to Home Screen” in the menu of your browser. Depending on the browser, the installed app
          has its own storage, separate from this tab (always on iPhone and iPad): set Trends up in the app, or export
          your data from the settings here and import it there.
        </span>
      )}
      <Button
        appearance="outline"
        variant="info"
        size="sm"
        onClick={() => {
          dismissInstallHint();
          setIsVisible(false);
        }}
      >
        Got it
      </Button>
    </Alert>
  );
}
