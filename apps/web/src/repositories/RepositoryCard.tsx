import type { ReactNode } from 'react';
import { useState } from 'react';

import type {
  CollectedRepository,
  Filters,
  RankChange,
  Repository,
  StarAcceleration,
  Trend,
  TrendWindow,
} from '@grasdouble/trends_core';
import { Badge, Card, Cluster, Icon, Text, VisuallyHidden } from '@grasdouble/lufa_design-system';
import { isLanguageFiltered, isTopicFiltered, toggleLanguage, toggleTopic } from '@grasdouble/trends_core';

import type { ListLayout } from '../storage/storage.ts';
import { formatAcceleration, formatCompact, formatInteger, formatScore, GAIN_LABELS } from '../format.ts';
import { HowItWorksLink } from '../how-it-works/HowItWorksLink.tsx';
import { FilterBadge } from './FilterBadge.tsx';
import { FlagButton, FlagMark } from './FlagReasons.tsx';
import { GitHubLink } from './GitHubLink.tsx';
import { OwnerAvatar } from './OwnerAvatar.tsx';
import { RankChangeMark } from './RankChangeMark.tsx';
import styles from './RepositoryCard.module.css';
import { RepositoryFacts } from './RepositoryFacts.tsx';
import { RepositoryLink } from './RepositoryLink.tsx';
import { StarCurve } from './StarCurve.tsx';

const MAX_VISIBLE_TOPICS = 6;

export type RepositoryCardProps = {
  /** Among rows, the card is a single row until the user opens it. */
  layout: ListLayout;
  repository: Repository & Partial<CollectedRepository>;
  /** Rank and trend in the window on display. */
  recommendation?: {
    rank: number;
    trend: Trend;
    window: TrendWindow;
    /** Absent when there is nothing to compare with. */
    rankChange?: { change: RankChange; since: string };
  };
  /** Rank and measure among the Emerging repositories. */
  emerging?: { rank: number; measure: StarAcceleration };
  /**
   * Date-time of the data the repository comes from. Without it, the repository is a snapshot: its figures are out of
   * date and not shown.
   */
  collectedAt?: string;
  /** Past day on display, for the page of the repository. */
  day?: string | null;
  /** Only for a repository of the current data. Never shown for a Suspect one, whose links must not get into the app. */
  website?: string;
  /** Turns the language and the topics into filters; without it, they are plain text. */
  filtering?: { filters: Filters; onChange: (filters: Filters) => void };
  /** Extra information about a repository shown outside of the recommendations. */
  note?: ReactNode;
  /** What a closed row says of it; `null` keeps its place among rows that have one. */
  rowNote?: ReactNode;
  /** Buttons. */
  children: ReactNode;
};

export function RepositoryCard({
  layout,
  repository,
  recommendation,
  emerging,
  collectedAt,
  day,
  website,
  filtering,
  note,
  rowNote,
  children,
}: RepositoryCardProps) {
  const { fullName, description, language, topics, stars, flag, dailyStars } = repository;
  const [isOpen, setIsOpen] = useState(false);
  const isRow = layout === 'rows' && !isOpen;
  const hiddenTopics = topics.slice(MAX_VISIBLE_TOPICS);

  const ranking = describeRanking({ recommendation, emerging });
  const className = [
    styles.card,
    layout === 'rows' && styles.listed,
    layout === 'rows' && (isOpen ? styles.open : styles.row),
    ranking && styles.ranked,
    flag && styles.flagged,
  ]
    .filter(Boolean)
    .join(' ');
  const nameStart = fullName.indexOf('/') + 1;

  return (
    <Card as="article" padding="sm" className={className}>
      <div className={styles.header}>
        <Text as="h2" variant="h6" weight="semibold" className={styles.title}>
          {ranking && (
            <span className={styles.rank}>
              <span>{ranking.rank}</span>
              {recommendation?.rankChange && <RankChangeMark {...recommendation.rankChange} />}
            </span>
          )}
          <OwnerAvatar fullName={fullName} />
          <RepositoryLink fullName={fullName} day={day} className={styles.link} aria-label={fullName}>
            {isRow ? (
              <>
                <span className={styles.owner}>{fullName.slice(0, nameStart)}</span>
                <span className={styles.name}>{fullName.slice(nameStart)}</span>
              </>
            ) : (
              fullName
            )}
          </RepositoryLink>
        </Text>
        {flag &&
          (isRow ? (
            <FlagMark flag={flag} className={styles.flagMark} />
          ) : (
            <FlagButton flag={flag} className={styles.flag} />
          ))}
        <GitHubLink repository={repository} className={styles.github} />
        {isRow && (
          <div className={styles.summary}>
            <span className={styles.language}>{language}</span>
            {ranking && (
              <>
                <span className={styles.rowScore}>
                  <VisuallyHidden>{ranking.label} </VisuallyHidden>
                  {recommendation && (
                    <span aria-hidden="true" className={styles.scoreLabel}>
                      Score{' '}
                    </span>
                  )}
                  <strong>{ranking.score}</strong>
                </span>
                <span className={styles.rowGain}>
                  <VisuallyHidden>{GAIN_LABELS[ranking.window]} </VisuallyHidden>+{formatInteger(ranking.gain)}
                </span>
              </>
            )}
            {rowNote !== undefined && <span className={styles.rowNote}>{rowNote}</span>}
          </div>
        )}
        {layout === 'rows' && (
          <button
            type="button"
            className={styles.toggle}
            aria-label={`Details of ${fullName}`}
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
          >
            <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} size="sm" />
          </button>
        )}
      </div>
      {!isRow && (
        <>
          {description && <Text className={styles.description}>{description}</Text>}
          {(language !== null || topics.length > 0) && (
            <Cluster as="ul" spacing="compact" className={styles.labels} aria-label="Language and topics">
              {language !== null && (
                <li>
                  {filtering ? (
                    <FilterBadge
                      kind="language"
                      value={language}
                      isPressed={isLanguageFiltered(filtering.filters, language)}
                      onToggle={() => filtering.onChange(toggleLanguage(filtering.filters, language))}
                    />
                  ) : (
                    <Badge variant="info" size="sm">
                      {language}
                    </Badge>
                  )}
                </li>
              )}
              {topics.slice(0, MAX_VISIBLE_TOPICS).map((topic) => (
                <li key={topic}>
                  {filtering ? (
                    <FilterBadge
                      kind="topic"
                      value={topic}
                      isPressed={isTopicFiltered(filtering.filters, topic)}
                      onToggle={() => filtering.onChange(toggleTopic(filtering.filters, topic))}
                    />
                  ) : (
                    <Badge size="sm">{topic}</Badge>
                  )}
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
            {collectedAt !== undefined && (
              <RepositoryFacts
                details={repository}
                collectedAt={collectedAt}
                website={flag?.level === 'suspect' ? undefined : website}
                fullName={fullName}
              />
            )}
            {collectedAt !== undefined && (
              <div className={styles.figures}>
                <dl className={styles.measures}>
                  {ranking && (
                    <>
                      <div>
                        <dt>
                          <HowItWorksLink
                            section={ranking.section}
                            className={styles.explained}
                            aria-label={`${ranking.label}: how it works`}
                          >
                            {ranking.label}
                          </HowItWorksLink>
                        </dt>
                        <dd className={styles.score}>{ranking.score}</dd>
                      </div>
                      <div>
                        <dt>{GAIN_LABELS[ranking.window]}</dt>
                        <dd>+{formatInteger(ranking.gain)}</dd>
                      </div>
                    </>
                  )}
                  {emerging && (
                    <div title="Median of the stars gained in each of up to 8 previous weeks">
                      <dt>
                        Usual<VisuallyHidden> week</VisuallyHidden>
                      </dt>
                      <dd>{formatCompact(emerging.measure.usual)}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Total stars</dt>
                    <dd title={formatInteger(stars)}>{formatCompact(stars)}</dd>
                  </div>
                </dl>
                {dailyStars && dailyStars.length > 0 && (
                  <StarCurve dailyStars={dailyStars} collectedAt={collectedAt} window={ranking?.window} />
                )}
              </div>
            )}
            {note}
            <div className={styles.actions}>{children}</div>
          </div>
        </>
      )}
    </Card>
  );
}

/** What ranks the repository in the view on display, and the window it is measured over. */
function describeRanking({ recommendation, emerging }: Pick<RepositoryCardProps, 'recommendation' | 'emerging'>) {
  if (recommendation) {
    const { rank, trend, window } = recommendation;
    const score = formatScore(trend.score);
    return { rank, window, section: 'trend-score' as const, label: 'Trend score', score, gain: trend.gain };
  }
  if (emerging) {
    const { acceleration, gain } = emerging.measure;
    const score = formatAcceleration(acceleration);
    const { rank } = emerging;
    return { rank, window: '7d' as const, section: 'emerging' as const, label: 'Acceleration', score, gain };
  }
  return undefined;
}
