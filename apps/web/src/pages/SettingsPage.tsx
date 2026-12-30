import { useState } from 'react';

import type { Repository, UserState } from '@grasdouble/trends_core';
import { Alert, Button, Text, useTheme } from '@grasdouble/lufa_design-system';

import { HowItWorksLink } from '../how-it-works/HowItWorksLink.tsx';
import { ImportButton } from '../profile/ImportButton.tsx';
import { ProfileForm } from '../profile/ProfileForm.tsx';
import { downloadUserState } from '../profile/user-state-file.ts';
import { SegmentedControl } from '../ui/SegmentedControl.tsx';
import { PageHeader } from './PageHeader.tsx';
import styles from './SettingsPage.module.css';

const COLOR_MODES = [
  { value: 'auto', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;

export type SettingsPageProps = {
  userState: UserState;
  repositories: readonly Repository[] | undefined;
};

export function SettingsPage({ userState, repositories }: SettingsPageProps) {
  const { mode, setMode } = useTheme();
  const [isImported, setIsImported] = useState(false);

  return (
    <div className={styles.page}>
      <PageHeader title="Settings" description="Changes are kept as you make them." />
      <ProfileForm profile={userState.profile} repositories={repositories} />
      <section className={styles.section}>
        <Text as="h2" variant="h5" weight="semibold">
          Appearance
        </Text>
        <div>
          <SegmentedControl
            label="Appearance"
            options={COLOR_MODES}
            value={mode === 'high-contrast' ? 'auto' : mode}
            onChange={setMode}
          />
        </div>
      </section>
      <section className={styles.section}>
        <Text as="h2" variant="h5" weight="semibold">
          Your data
        </Text>
        <Text color="secondary">
          Your profile, saved and dismissed repositories only exist in this browser. Export them to keep a copy or to
          move to another browser or device. Trends installed on the Home Screen of an iPhone or iPad has its own
          storage, separate from Safari.
        </Text>
        <div className={styles.buttons}>
          <Button
            appearance="outline"
            variant="neutral"
            iconLeft="download"
            onClick={() => downloadUserState(userState)}
          >
            Export to a file
          </Button>
          <ImportButton userState={userState} onImported={() => setIsImported(true)} />
        </div>
        {isImported && <Alert variant="success">Your data has been imported.</Alert>}
      </section>
      <section className={styles.section}>
        <Text as="h2" variant="h5" weight="semibold">
          About the ranking
        </Text>
        <Text color="secondary">
          Where the repositories come from, how they are ranked, and why some are Suspect or Caution.
        </Text>
        <div>
          <HowItWorksLink>How it works</HowItWorksLink>
        </div>
      </section>
    </div>
  );
}
