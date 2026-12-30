import type { Flag, FlagLevel, FlagReason } from '@grasdouble/trends_core';
import { Accordion, Alert, Icon, Stack } from '@grasdouble/lufa_design-system';

import { WarningTriangleIcon } from '../ui/WarningTriangleIcon.tsx';
import styles from './FlagReasons.module.css';

const LEVEL_LABELS: Readonly<Record<FlagLevel, string>> = { suspect: 'Suspect', caution: 'Caution' };

const REASON_LABELS: Readonly<Record<FlagReason, string>> = {
  'few-forks': 'Few forks for this number of stars',
  'few-contributions': 'Few issues and pull requests for this number of stars',
  'few-watchers': 'Few watchers for this number of stars',
  'new-owner': 'The account of the owner was new when the repository was created',
};

/** Collapsed on a card: a tap or the keyboard opens the reasons. */
export function FlagDisclosure({ flag }: { flag: Flag }) {
  return (
    <Accordion summary={<FlagSummary flag={flag} />} indicator="chevron">
      <FlagDetails flag={flag} />
    </Accordion>
  );
}

/** Where there is no room for words. */
export function FlagMark({ flag: { level } }: { flag: Flag }) {
  return <LevelIcon level={level} size="xs" title={LEVEL_LABELS[level]} />;
}

export function FlagAlert({ flag }: { flag: Flag }) {
  return (
    <Alert variant="warning">
      <Stack spacing="compact">
        <strong>
          <FlagSummary flag={flag} />
        </strong>
        <FlagDetails flag={flag} />
        {flag.level === 'suspect' && <span>Its README is not shown in Trends.</span>}
      </Stack>
    </Alert>
  );
}

/** A shape for each level: the color alone would not tell them apart. */
function LevelIcon({ level, size, title }: { level: FlagLevel; size: 'xs' | 'sm'; title: string }) {
  return level === 'suspect' ? (
    <WarningTriangleIcon size={size} title={title} />
  ) : (
    <Icon name="alert-circle" size={size} color="warning" title={title} />
  );
}

function FlagSummary({ flag }: { flag: Flag }) {
  return (
    <span className={styles.summary}>
      <LevelIcon level={flag.level} size="sm" title="Warning" />
      {LEVEL_LABELS[flag.level]}: unusual activity compared to stars
    </span>
  );
}

function FlagDetails({ flag }: { flag: Flag }) {
  return (
    <div>
      <ul className={styles.reasons}>
        {flag.reasons.map((reason) => (
          <li key={reason}>{REASON_LABELS[reason]}</li>
        ))}
      </ul>
      <p>This is an automatic estimate and can have an ordinary explanation.</p>
    </div>
  );
}
