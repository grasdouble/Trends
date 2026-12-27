import type { TrendingRepository, UserState } from '@grasdouble/trends_core';
import { Button, Text } from '@grasdouble/lufa_design-system';

import { InstallHint } from '../install/InstallHint.tsx';
import { ImportButton } from '../profile/ImportButton.tsx';
import { ProfileForm } from '../profile/ProfileForm.tsx';
import { navigate } from '../routing.ts';
import { userStateStore } from '../storage/storage.ts';
import { PageHeader } from './PageHeader.tsx';
import styles from './SettingsPage.module.css';

export type SetupPageProps = {
  userState: UserState;
  trending: readonly TrendingRepository[] | undefined;
};

export function SetupPage({ userState, trending }: SetupPageProps) {
  const { tastes } = userState.profile;
  const hasTastes = tastes.languages.length + tastes.topics.length > 0;

  const finish = () => {
    // Stores the profile even when it was left as is: setup does not come back at the next launch.
    userStateStore.update((state) => state);
    navigate(hasTastes ? 'for-you' : 'all');
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title="Welcome to Trends"
        description="Discover the GitHub repositories whose stars are rising fast. Say what you like: everything stays in this browser, and you can change it later in the settings."
      />
      <InstallHint />
      <ProfileForm profile={userState.profile} trending={trending} />
      <div className={styles.buttons}>
        <Button onClick={finish} appearance={hasTastes ? 'solid' : 'outline'}>
          {hasTastes ? 'See my recommendations' : 'Skip for now'}
        </Button>
      </div>
      <section className={styles.section}>
        <Text as="h2" variant="h5" weight="semibold">
          Already using Trends elsewhere?
        </Text>
        <Text color="secondary">Export your data from its settings there, then import the file here.</Text>
        <ImportButton userState={userState} onImported={() => navigate('for-you')} />
      </section>
    </div>
  );
}
