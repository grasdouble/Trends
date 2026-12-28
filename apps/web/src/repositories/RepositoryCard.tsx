import type { ReactNode } from 'react';

import type { Repository, Trend } from '@grasdouble/trends_core';
import { Badge, Card, Cluster, Icon, Link, Text } from '@grasdouble/lufa_design-system';

import { formatCompact, formatInteger, formatScore } from '../format.ts';
import { FlagDisclosure } from './FlagReasons.tsx';
import { OwnerAvatar } from './OwnerAvatar.tsx';
import styles from './RepositoryCard.module.css';

const MAX_VISIBLE_TOPICS = 6;

export type RepositoryCardProps = {
  repository: Repository;
  /** Rank and trend in the window on display. */
  recommendation?: { rank: number; trend: Trend; windowLabel: string };
  /** The repository is not in the current data: its figures are out of date and not shown. */
  isSnapshot?: boolean;
  /** Extra information about a repository shown outside of the recommendations. */
  note?: ReactNode;
  /** Buttons. */
  children: ReactNode;
};

export function RepositoryCard({
  repository,
  recommendation,
  isSnapshot = false,
  note,
  children,
}: RepositoryCardProps) {
  const { fullName, url, description, language, topics, stars, flag } = repository;
  const hiddenTopics = topics.slice(MAX_VISIBLE_TOPICS);

  return (
    <Card as="article" padding="sm" className={styles.card}>
      <Text as="h2" variant="h6" weight="semibold" className={styles.title}>
        {recommendation && <span className={styles.rank}>{recommendation.rank}</span>}
        <OwnerAvatar fullName={fullName} />
        <Link href={url} target="_blank" className={styles.link}>
          {fullName} <Icon name="external-link" size="xs" title="(opens GitHub)" className={styles.linkIcon} />
        </Link>
      </Text>
      {flag && <FlagDisclosure flag={flag} />}
      {description && <Text className={styles.description}>{description}</Text>}
      {(language !== null || topics.length > 0) && (
        <Cluster as="ul" spacing="compact" className={styles.labels} aria-label="Language and topics">
          {language !== null && (
            <li>
              <Badge variant="info" size="sm">
                {language}
              </Badge>
            </li>
          )}
          {topics.slice(0, MAX_VISIBLE_TOPICS).map((topic) => (
            <li key={topic}>
              <Badge size="sm">{topic}</Badge>
            </li>
          ))}
          {hiddenTopics.length > 0 && (
            <li title={hiddenTopics.join(', ')}>
              <Badge size="sm">+{hiddenTopics.length}</Badge>
            </li>
          )}
        </Cluster>
      )}
      <div className={styles.footer}>
        {!isSnapshot && (
          <dl className={styles.measures}>
            {recommendation && (
              <>
                <div>
                  <dt>Trend score</dt>
                  <dd className={styles.score}>{formatScore(recommendation.trend.score)}</dd>
                </div>
                <div>
                  <dt>Gained in {recommendation.windowLabel}</dt>
                  <dd>+{formatInteger(recommendation.trend.gain)}</dd>
                </div>
              </>
            )}
            <div>
              <dt>Total stars</dt>
              <dd title={formatInteger(stars)}>{formatCompact(stars)}</dd>
            </div>
          </dl>
        )}
        {note}
        <div className={styles.actions}>{children}</div>
      </div>
    </Card>
  );
}
