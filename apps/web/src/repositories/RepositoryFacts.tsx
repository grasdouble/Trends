import type { ReactNode } from 'react';

import type { RepositoryDetails } from '@grasdouble/trends_core';
import { isWebUrl } from '@grasdouble/trends_core';

import { formatAge, formatDay } from '../format.ts';
import styles from './RepositoryFacts.module.css';

export type RepositoryFactsProps = {
  /** Data published before these details existed has none of them. */
  details: Pick<RepositoryDetails, 'createdOn' | 'pushedOn' | 'license'>;
  /** ISO 8601 date-time to which the ages are relative. */
  collectedAt: string;
  website?: string;
  /** Full name of the repository. */
  fullName: string;
};

export function RepositoryFacts({ details, collectedAt, website, fullName }: RepositoryFactsProps) {
  const { createdOn, pushedOn, license } = details;
  const age = (day: string) => (
    <time dateTime={day} title={formatDay(day)}>
      {formatAge(day, collectedAt)}
    </time>
  );
  const facts: { key: string; content: ReactNode }[] = [];
  if (createdOn) facts.push({ key: 'created', content: <>Created {age(createdOn)}</> });
  // Null is known to have none, undefined is not known.
  if (license !== undefined) facts.push({ key: 'license', content: describeLicense(license) });
  if (pushedOn) facts.push({ key: 'pushed', content: <>Last push {age(pushedOn)}</> });
  if (website && isWebUrl(website)) {
    facts.push({
      key: 'website',
      content: (
        <a
          href={website}
          target="_blank"
          rel="noopener noreferrer"
          title={website}
          aria-label={`Website of ${fullName}`}
        >
          Website
        </a>
      ),
    });
  }
  if (facts.length === 0) return null;
  return (
    <ul aria-label="Facts" className={styles.facts}>
      {facts.map(({ key, content }) => (
        <li key={key}>{content}</li>
      ))}
    </ul>
  );
}

function describeLicense(license: string | null): string {
  if (license === null) return 'No license';
  // One that GitHub does not recognize.
  return license === 'Other' ? 'Other license' : license;
}
