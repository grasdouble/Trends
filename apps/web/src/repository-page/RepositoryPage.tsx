import type { ReactNode } from 'react';
import { useMemo, useRef, useState } from 'react';

import type { Repository, UserState } from '@grasdouble/trends_core';
import { Alert, Badge, Button, Cluster, Text } from '@grasdouble/lufa_design-system';
import { selectSimilar } from '@grasdouble/trends_core';

import type { CurrentRepository } from '../data/current-repositories.ts';
import type { RepositoryActions } from '../repositories/repository-actions.ts';
import type { RepositoryLocation } from '../routing.ts';
import type { FoundRepository } from './find-repository.ts';
import { starsDay } from '../data/current-repositories.ts';
import { formatDateTime, formatDay } from '../format.ts';
import { Readme } from '../readme/Readme.tsx';
import { FlagAlert } from '../repositories/FlagReasons.tsx';
import { NotCollectedNote } from '../repositories/NotCollectedNote.tsx';
import { SaveButton } from '../repositories/RepositoryActionButtons.tsx';
import { closeRepository } from '../routing.ts';
import { Dialog } from '../ui/Dialog.tsx';
import { GitHubIcon } from '../ui/GitHubIcon.tsx';
import { ShareIcon } from '../ui/ShareIcon.tsx';
import { RepositoryDetailList } from './RepositoryDetailList.tsx';
import { RepositoryFigures } from './RepositoryFigures.tsx';
import styles from './RepositoryPage.module.css';
import { Section } from './Section.tsx';
import { SimilarRepositories } from './SimilarRepositories.tsx';

export type RepositoryPageProps = {
  location: RepositoryLocation;
  found: FoundRepository;
  /** Day of the latest data, as `YYYY-MM-DD`. */
  latestDay: string | undefined;
  /** Repositories of the latest data; undefined until it is loaded. */
  currentRepositories: readonly CurrentRepository[] | undefined;
  userState: UserState;
  actions: RepositoryActions;
  /** Must close the page too. */
  onDismiss: (repository: Repository) => void;
  /** Shares the address of the page. */
  onShare: (location: RepositoryLocation) => void;
  /** Loads the data again. */
  onReload: () => void;
  /** The messages of the app. */
  toast: ReactNode;
};

/** Everything known of a repository, over the page it was opened from. */
export function RepositoryPage({ location, found, latestDay, onReload, toast, ...props }: RepositoryPageProps) {
  const isKnown = found.status === 'collected' || found.status === 'snapshot';
  const fullName = isKnown ? found.repository.fullName : location.fullName;
  // The name was checked when the address was read.
  const url = isKnown ? found.repository.url : `https://github.com/${fullName}`;
  return (
    <Dialog placement="side" title={fullName} onClose={closeRepository} overlay={toast}>
      <div className={styles.page}>
        {found.status === 'loading' && (
          <Text role="status" color="secondary">
            Loading the repository…
          </Text>
        )}
        {found.status === 'failed' && (
          <>
            <Alert variant="warning">The data could not be loaded. Check your connection and try again.</Alert>
            <div className={styles.actions}>
              <Button appearance="outline" variant="neutral" size="sm" onClick={onReload}>
                Try again
              </Button>
              <GitHubButton url={url} />
            </div>
          </>
        )}
        {found.status === 'unknown' && (
          <>
            <Alert>
              This repository is not in the current data. Trends only knows the ones that are Trending or Emerging: see
              it on GitHub.
            </Alert>
            <div className={styles.actions}>
              <GitHubButton url={url} />
            </div>
          </>
        )}
        {found.status === 'snapshot' && (
          <>
            <About repository={found.repository} />
            {found.isLeftOut && <NotCollectedNote />}
            <div className={styles.actions}>
              <GitHubButton url={url} />
            </div>
          </>
        )}
        {found.status === 'collected' && (
          <>
            {found.day !== null && <Alert>Past day: {formatDay(found.day)}</Alert>}
            {found.day === null && location.day !== null && location.day !== latestDay && (
              <Alert variant="warning">
                The figures of {formatDay(location.day)} are not available. These are the latest ones.
              </Alert>
            )}
            <Collected {...props} {...found} />
          </>
        )}
      </div>
    </Dialog>
  );
}

function Collected({
  repository,
  current,
  isLeftOut,
  collectedAt,
  day,
  currentRepositories,
  userState,
  actions,
  onDismiss,
  onShare,
}: Omit<Extract<FoundRepository, { status: 'collected' }>, 'status'> &
  Pick<RepositoryPageProps, 'currentRepositories' | 'userState' | 'actions' | 'onDismiss' | 'onShare'>) {
  // Saved or dismissed from a past day, a repository keeps its latest known details.
  const target = current ?? repository;
  const suspect = [target, repository].find(({ flag }) => flag?.level === 'suspect');
  const { profile, saved, dismissed } = userState;
  const isIn = (list: readonly Repository[]) => list.some(({ id }) => id === repository.id);
  const similar = useMemo(
    () => selectSimilar(repository, currentRepositories ?? [], { profile, dismissed }),
    [repository, currentRepositories, profile, dismissed]
  );

  return (
    <>
      <About repository={{ ...repository, flag: (suspect ?? target).flag }} />
      {isLeftOut && <NotCollectedNote />}
      <div className={styles.actions}>
        <SaveButton
          repository={target}
          actions={actions}
          isSaved={isIn(saved)}
          savedOn={starsDay(current, collectedAt)}
        />
        {isIn(dismissed) ? (
          <Button
            appearance="outline"
            variant="neutral"
            size="sm"
            iconLeft="plus"
            onClick={() => actions.restore(target)}
          >
            Restore
          </Button>
        ) : (
          <Button appearance="outline" variant="neutral" size="sm" iconLeft="eye-off" onClick={() => onDismiss(target)}>
            Dismiss
          </Button>
        )}
        {!suspect && (
          <Button
            appearance="outline"
            variant="neutral"
            size="sm"
            onClick={() => onShare({ fullName: repository.fullName, day })}
          >
            <span className={styles.label}>
              <ShareIcon /> Share
            </span>
          </Button>
        )}
        <GitHubButton url={target.url} />
      </div>
      <Section title="Stars">
        <RepositoryFigures repository={repository} collectedAt={collectedAt} />
        <Text variant="caption" color="secondary">
          Collected on <time dateTime={collectedAt}>{formatDateTime(new Date(collectedAt))}</time>
        </Text>
      </Section>
      <RepositoryDetailList
        details={repository}
        collectedAt={collectedAt}
        website={suspect ? undefined : current?.website}
      />
      {/* A Suspect repository must not get its links into the app: its README is not even requested. */}
      {current && !suspect && <ReadmeSection key={current.fullName} fullName={current.fullName} />}
      {similar.length > 0 && (
        <Section title="Similar repositories">
          <SimilarRepositories repositories={similar} />
        </Section>
      )}
    </>
  );
}

function About({ repository: { description, language, topics, flag } }: { repository: Repository }) {
  return (
    <>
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
          {topics.map((topic) => (
            <li key={topic}>
              <Badge size="sm">{topic}</Badge>
            </li>
          ))}
        </Cluster>
      )}
      {flag && <FlagAlert flag={flag} />}
    </>
  );
}

function GitHubButton({ url }: { url: string }) {
  return (
    <Button
      as="a"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      appearance="outline"
      variant="neutral"
      size="sm"
      aria-label="Open on GitHub"
    >
      <span className={styles.label}>
        <GitHubIcon size={16} /> GitHub
      </span>
    </Button>
  );
}

/** On demand: GitHub only allows 60 requests per hour. */
function ReadmeSection({ fullName }: { fullName: string }) {
  const [isShown, setIsShown] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  return (
    <Section title="README">
      <div ref={contentRef} tabIndex={-1} className={styles.readme}>
        {isShown ? (
          <Readme fullName={fullName} />
        ) : (
          <Button
            appearance="outline"
            variant="neutral"
            onClick={() => {
              // The button goes away.
              contentRef.current?.focus({ preventScroll: true });
              setIsShown(true);
            }}
          >
            Show README
          </Button>
        )}
      </div>
    </Section>
  );
}
