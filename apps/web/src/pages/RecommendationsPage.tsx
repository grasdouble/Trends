import { useMemo } from 'react';

import type { TrendWindow, UserState } from '@grasdouble/trends_core';
import { Alert, Button, Text } from '@grasdouble/lufa_design-system';
import { selectAll, selectForYou, TREND_WINDOWS } from '@grasdouble/trends_core';

import type { TrendsDataState } from '../data/useTrendsData.ts';
import type { RepositoryActions } from '../repositories/repository-actions.ts';
import { formatCount, formatDateTime, WINDOW_LABELS } from '../format.ts';
import { ReadmeButton, RemovalButton, SaveButton } from '../repositories/RepositoryActionButtons.tsx';
import { RepositoryCard } from '../repositories/RepositoryCard.tsx';
import { RepositoryList } from '../repositories/RepositoryList.tsx';
import { navigate, routeHref } from '../routing.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { SegmentedControl } from '../ui/SegmentedControl.tsx';
import { Tabs } from '../ui/Tabs.tsx';
import styles from './RecommendationsPage.module.css';

type View = 'for-you' | 'all';

const VIEWS = [
  { value: 'for-you', label: 'For you' },
  { value: 'all', label: 'All' },
] as const;

const WINDOW_OPTIONS = TREND_WINDOWS.map((value) => ({ value, label: WINDOW_LABELS[value] }));

export type RecommendationsPageProps = {
  view: View;
  window: TrendWindow;
  onWindowChange: (window: TrendWindow) => void;
  trends: TrendsDataState;
  onReload: () => void;
  userState: UserState;
  actions: RepositoryActions;
};

export function RecommendationsPage(props: RecommendationsPageProps) {
  const { view, window, onWindowChange, trends, onReload } = props;
  return (
    <>
      <Text as="h1" variant="h3" weight="semibold" className={styles.title}>
        Trending repositories
      </Text>
      <Tabs label="View" tabs={VIEWS} value={view} onChange={navigate}>
        <div className={styles.toolbar}>
          <SegmentedControl label="Window" options={WINDOW_OPTIONS} value={window} onChange={onWindowChange} />
          <Text variant="body-small" color="secondary">
            Ranked by Trend score: stars gained relative to the size of the repository.
            {window === '24h' && ' 24h is the last complete day (UTC).'}
          </Text>
          {trends.status === 'ready' && <DataDate generatedAt={trends.data.generatedAt} isStale={trends.isStale} />}
        </div>
        {trends.status === 'ready' ? (
          <Recommendations {...props} repositories={trends.data.repositories} />
        ) : (
          <TrendsStatus status={trends.status} onReload={onReload} />
        )}
      </Tabs>
    </>
  );
}

function DataDate({ generatedAt, isStale }: { generatedAt: string; isStale: boolean }) {
  const date = <time dateTime={generatedAt}>{formatDateTime(new Date(generatedAt))}</time>;
  return isStale ? (
    <Alert variant="warning">The data is more than 48 hours old: it was collected on {date}.</Alert>
  ) : (
    <Text variant="body-small" color="secondary">
      Data collected on {date}
    </Text>
  );
}

function TrendsStatus({ status, onReload }: { status: 'loading' | 'missing' | 'error'; onReload: () => void }) {
  if (status === 'loading') {
    return (
      <Text role="status" color="secondary" align="center">
        Loading the trending repositories…
      </Text>
    );
  }
  const reloadButton = (
    <Button appearance="outline" variant="neutral" onClick={onReload}>
      Try again
    </Button>
  );
  return status === 'missing' ? (
    <EmptyState
      title="No data yet"
      description="The trending repositories have not been collected yet. They are collected regularly: come back soon."
      action={reloadButton}
    />
  ) : (
    <EmptyState
      title="The data could not be loaded"
      description="Check your connection and try again. Your profile and your saved repositories are not affected."
      action={reloadButton}
    />
  );
}

function Recommendations({
  view,
  window,
  repositories,
  userState,
  actions,
}: Pick<RecommendationsPageProps, 'view' | 'window' | 'userState' | 'actions'> & {
  repositories: Parameters<typeof selectAll>[0];
}) {
  const { profile, saved, dismissed } = userState;
  const recommendations = useMemo(
    () => (view === 'all' ? selectAll : selectForYou)(repositories, window, { profile, dismissed }),
    [view, repositories, window, profile, dismissed]
  );
  const savedIds = useMemo(() => new Set(saved.map(({ id }) => id)), [saved]);

  if (recommendations.length === 0) return <NoRecommendation view={view} profile={profile} />;

  return (
    <>
      <Text role="status" variant="body-small" color="secondary" className={styles.count}>
        {formatCount(recommendations.length, 'repository', 'repositories')}
      </Text>
      <RepositoryList
        key={`${view} ${window}`}
        label="Trending repositories, by descending Trend score"
        items={recommendations}
        getRepository={({ repository }) => repository}
      >
        {({ repository, trend }, index) => (
          <RepositoryCard
            repository={repository}
            recommendation={{ rank: index + 1, trend, windowLabel: WINDOW_LABELS[window] }}
          >
            <SaveButton repository={repository} actions={actions} isSaved={savedIds.has(repository.id)} />
            <RemovalButton iconLeft="eye-off" label="Dismiss" repository={repository} onRemove={actions.dismiss} />
            <ReadmeButton repository={repository} actions={actions} />
          </RepositoryCard>
        )}
      </RepositoryList>
    </>
  );
}

function NoRecommendation({ view, profile }: { view: View; profile: UserState['profile'] }) {
  if (view === 'all') {
    return (
      <EmptyState
        title="Nothing to show in this window"
        description="No repository is trending here, or your exclusions and dismissed repositories leave none. Try another window."
      />
    );
  }
  const { languages, topics } = profile.tastes;
  return languages.length + topics.length === 0 ? (
    <EmptyState
      title="Tell Trends what you like"
      description="Pick languages and topics to get the trending repositories that match your tastes."
      action={
        <Button as="a" href={routeHref('setup')}>
          Choose my tastes
        </Button>
      }
    />
  ) : (
    <EmptyState
      title="No match in this window"
      description="No trending repository matches your tastes. Try another window, see all of them, or add tastes."
      action={
        <div className={styles.emptyActions}>
          <Button as="a" href={routeHref('all')}>
            See all
          </Button>
          <Button as="a" href={routeHref('settings')} appearance="outline" variant="neutral">
            Edit my tastes
          </Button>
        </div>
      }
    />
  );
}
