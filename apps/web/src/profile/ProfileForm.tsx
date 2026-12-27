import { useMemo } from 'react';

import type { Profile, RepositoryCriteria, TrendingRepository, TrendWindow } from '@grasdouble/trends_core';
import { Text } from '@grasdouble/lufa_design-system';
import { TREND_WINDOWS } from '@grasdouble/trends_core';

import { WINDOW_LABELS } from '../format.ts';
import { userStateStore } from '../storage/storage.ts';
import { MultiSelect } from '../ui/MultiSelect.tsx';
import { SegmentedControl } from '../ui/SegmentedControl.tsx';
import { collectProfileOptions, toLanguage, toTopic } from './profile-options.ts';
import styles from './ProfileForm.module.css';

const WINDOW_OPTIONS = TREND_WINDOWS.map((value) => ({ value, label: WINDOW_LABELS[value] }));

export type ProfileFormProps = {
  profile: Profile;
  /** Undefined until the data is loaded. */
  trending: readonly TrendingRepository[] | undefined;
};

/** Every change is stored right away. */
export function ProfileForm({ profile, trending }: ProfileFormProps) {
  const options = useMemo(() => collectProfileOptions(trending ?? []), [trending]);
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
          Repositories matching any of these never show up in For you nor in All, even if they match your tastes.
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
        onAdd={(language) => addCriterion(group, 'languages', language)}
        onRemove={(language) => removeCriterion(group, 'languages', language)}
      />
      <MultiSelect
        label={`${adjective} topics`}
        placeholder="Search or add a topic"
        options={options.topics}
        selected={criteria.topics}
        emptyText="Type a topic to add it"
        toCustomValue={toTopic}
        onAdd={(topic) => addCriterion(group, 'topics', topic)}
        onRemove={(topic) => removeCriterion(group, 'topics', topic)}
      />
    </>
  );
}

function setDefaultWindow(defaultWindow: TrendWindow) {
  userStateStore.update((state) => ({ ...state, profile: { ...state.profile, defaultWindow } }));
}

function addCriterion(group: CriteriaFieldsProps['group'], kind: keyof RepositoryCriteria, value: string) {
  changeCriteria(group, kind, (values) => (values.includes(value) ? values : [...values, value]));
}

function removeCriterion(group: CriteriaFieldsProps['group'], kind: keyof RepositoryCriteria, value: string) {
  changeCriteria(group, kind, (values) => values.filter((candidate) => candidate !== value));
}

function changeCriteria(
  group: CriteriaFieldsProps['group'],
  kind: keyof RepositoryCriteria,
  change: (values: string[]) => string[]
) {
  userStateStore.update((state) => {
    const criteria = state.profile[group];
    return { ...state, profile: { ...state.profile, [group]: { ...criteria, [kind]: change(criteria[kind]) } } };
  });
}
