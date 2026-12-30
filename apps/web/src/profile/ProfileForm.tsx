import { useMemo } from 'react';

import type { Profile, Repository, RepositoryCriteria, TrendWindow } from '@grasdouble/trends_core';
import { Text } from '@grasdouble/lufa_design-system';
import { addCriterion, removeCriterion, TREND_WINDOWS } from '@grasdouble/trends_core';

import { WINDOW_LABELS } from '../format.ts';
import { updateProfile } from '../storage/storage.ts';
import { MultiSelect } from '../ui/MultiSelect.tsx';
import { SegmentedControl } from '../ui/SegmentedControl.tsx';
import { collectProfileOptions, toLanguage, toTopic } from './profile-options.ts';
import styles from './ProfileForm.module.css';

const WINDOW_OPTIONS = TREND_WINDOWS.map((value) => ({ value, label: WINDOW_LABELS[value] }));

export type ProfileFormProps = {
  profile: Profile;
  /** Undefined until the data is loaded. */
  repositories: readonly Repository[] | undefined;
};

/** Every change is stored right away. */
export function ProfileForm({ profile, repositories }: ProfileFormProps) {
  const options = useMemo(() => collectProfileOptions(repositories ?? []), [repositories]);
  return (
    <div className={styles.form}>
      <section className={styles.section}>
        <Text as="h2" variant="h5" weight="semibold">
          Tastes
        </Text>
        <Text variant="body-small" color="secondary">
          For you shows the trending repositories matching any of these languages or topics.
        </Text>
        <CriteriaFields group="tastes" adjective="Preferred" criteria={profile.tastes} options={options} />
      </section>
      <section className={styles.section}>
        <Text as="h2" variant="h5" weight="semibold">
          Exclusions
        </Text>
        <Text variant="body-small" color="secondary">
          Repositories matching any of these never show up in For you, All nor Emerging, even if they match your tastes.
        </Text>
        <CriteriaFields group="exclusions" adjective="Excluded" criteria={profile.exclusions} options={options} />
      </section>
      <section className={styles.section}>
        <Text as="h2" variant="h5" weight="semibold">
          Default window
        </Text>
        <Text variant="body-small" color="secondary">
          The period over which the rise in stars is measured when you open Trends.
        </Text>
        <div>
          <SegmentedControl
            label="Default window"
            options={WINDOW_OPTIONS}
            value={profile.defaultWindow}
            onChange={setDefaultWindow}
          />
        </div>
      </section>
    </div>
  );
}

type CriteriaFieldsProps = {
  group: 'tastes' | 'exclusions';
  adjective: string;
  criteria: RepositoryCriteria;
  options: RepositoryCriteria;
};

function CriteriaFields({ group, adjective, criteria, options }: CriteriaFieldsProps) {
  return (
    <>
      <MultiSelect
        label={`${adjective} languages`}
        placeholder="Search or add a language"
        options={options.languages}
        selected={criteria.languages}
        emptyText="Type a language to add it"
        toCustomValue={toLanguage}
        onAdd={(value) => updateProfile((profile) => addCriterion(profile, group, { kind: 'languages', value }))}
        onRemove={(value) => updateProfile((profile) => removeCriterion(profile, group, { kind: 'languages', value }))}
      />
      <MultiSelect
        label={`${adjective} topics`}
        placeholder="Search or add a topic"
        options={options.topics}
        selected={criteria.topics}
        emptyText="Type a topic to add it"
        toCustomValue={toTopic}
        onAdd={(value) => updateProfile((profile) => addCriterion(profile, group, { kind: 'topics', value }))}
        onRemove={(value) => updateProfile((profile) => removeCriterion(profile, group, { kind: 'topics', value }))}
      />
    </>
  );
}

function setDefaultWindow(defaultWindow: TrendWindow) {
  updateProfile((profile) => ({ ...profile, defaultWindow }));
}
