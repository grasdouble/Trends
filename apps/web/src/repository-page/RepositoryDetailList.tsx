import type { ReactNode } from 'react';

import type { RepositoryDetails } from '@grasdouble/trends_core';
import { isWebUrl } from '@grasdouble/trends_core';

import { formatAge, formatDay, formatInteger, formatLicense } from '../format.ts';
import styles from './RepositoryDetailList.module.css';
import { Section } from './Section.tsx';

export type RepositoryDetailListProps = {
  /** Data published before some of these details existed does not have them: they are left out. */
  details: RepositoryDetails;
  /** ISO 8601 date-time to which the ages are relative. */
  collectedAt: string;
  website?: string;
};

export function RepositoryDetailList({ details, collectedAt, website }: RepositoryDetailListProps) {
  const { forks, issues, pullRequests, watchers, latestRelease, license, createdOn, pushedOn } = details;
  const day = (value: string) => (
    <>
      <time dateTime={value}>{formatDay(value)}</time>{' '}
      <span className={styles.age}>({formatAge(value, collectedAt)})</span>
    </>
  );
  // Null is known to have none, undefined is not known.
  const entries: [label: string, value: ReactNode][] = [];
  if (forks !== undefined) entries.push(['Forks', formatInteger(forks)]);
  if (issues !== undefined) {
    entries.push(['Issues, open and closed', issues === null ? 'Disabled' : formatInteger(issues)]);
  }
  if (pullRequests !== undefined) entries.push(['Pull requests, open and closed', formatInteger(pullRequests)]);
  if (watchers !== undefined) entries.push(['Watchers', formatInteger(watchers)]);
  if (latestRelease !== undefined) {
    entries.push([
      'Latest release',
      latestRelease === null ? (
        'No release'
      ) : (
        <>
          {latestRelease.tag}
          {latestRelease.publishedOn && <div>{day(latestRelease.publishedOn)}</div>}
        </>
      ),
    ]);
  }
  if (license !== undefined) entries.push(['License', formatLicense(license)]);
  if (createdOn) entries.push(['Created', day(createdOn)]);
  if (pushedOn) entries.push(['Last push', day(pushedOn)]);
  if (website && isWebUrl(website)) {
    entries.push([
      'Website',
      <a key="website" href={website} target="_blank" rel="noopener noreferrer" className={styles.website}>
        {website.replace(/^https?:\/\/|\/$/gi, '')}
      </a>,
    ]);
  }
  if (entries.length === 0) return null;
  return (
    <Section title="Details">
      <dl className={styles.details}>
        {entries.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}
