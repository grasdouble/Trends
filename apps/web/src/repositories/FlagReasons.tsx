import type { Flag, FlagLevel, FlagReason } from '@grasdouble/trends_core';
import { Alert, Icon, Stack } from '@grasdouble/lufa_design-system';

import { HowItWorksLink } from '../how-it-works/HowItWorksLink.tsx';
import { PopoverButton } from '../ui/PopoverButton.tsx';
import { WarningTriangleIcon } from '../ui/WarningTriangleIcon.tsx';
import styles from './FlagReasons.module.css';

const LEVEL_LABELS: Readonly<Record<FlagLevel, string>> = { suspect: 'Suspect', caution: 'Caution' };

const describeLevel = (level: FlagLevel) => `${LEVEL_LABELS[level]}: unusual activity compared to stars`;

const REASON_LABELS: Readonly<Record<FlagReason, string>> = {
  'few-forks': 'Few forks for this number of stars',
  'few-contributions': 'Few issues and pull requests for this number of stars',
  'few-watchers': 'Few watchers for this number of stars',
  'new-owner': 'The account of the owner was new when the repository was created',
};

/** On a card: an icon that opens the reasons. */
export function FlagButton({ flag, className }: { flag: Flag; className?: string }) {
  const { level } = flag;
  return (
    <PopoverButton
      label={describeLevel(level)}
      className={className}
      icon={<LevelIcon level={level} size="sm" title={LEVEL_LABELS[level]} />}
    >
      <Stack spacing="compact">
        <strong>{describeLevel(level)}</strong>
        <FlagDetails flag={flag} />
      </Stack>
    </PopoverButton>
  );
}

/** Where there is no room for words. */
export function FlagMark({ flag: { level }, className }: { flag: Flag; className?: string }) {
  return (
    <span className={className}>
      <LevelIcon level={level} size="xs" title={LEVEL_LABELS[level]} />
    </span>
  );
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
      {describeLevel(flag.level)}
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
      <p>
        This is an automatic estimate and can have an ordinary explanation.{' '}
        <HowItWorksLink section="unusual-activity" aria-label="Why? How Suspect and Caution are decided">
          Why?
        </HowItWorksLink>
      </p>
    </div>
  );
}
