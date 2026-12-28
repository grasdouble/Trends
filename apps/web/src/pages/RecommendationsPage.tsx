import { useMemo, useState } from 'react';

import type { TrendingRepository, TrendsData, TrendWindow, UserState } from '@grasdouble/trends_core';
import { Alert, Button, Text, VisuallyHidden } from '@grasdouble/lufa_design-system';
import {
  hasTastes,
  onlySuspects,
  selectAll,
  selectForYou,
  TREND_WINDOWS,
  withoutSuspects,
} from '@grasdouble/trends_core';

import type { PastDay } from '../data/usePastDay.ts';
import type { TrendsDataState } from '../data/useTrendsData.ts';
import type { RepositoryActions } from '../repositories/repository-actions.ts';
import { formatCount, formatDateTime, formatDay, formatInteger, WINDOW_LABELS } from '../format.ts';
import { InstallHint } from '../install/InstallHint.tsx';
import { ReadmeButton, RemovalButton, SaveButton } from '../repositories/RepositoryActionButtons.tsx';
import { RepositoryCard } from '../repositories/RepositoryCard.tsx';
import { RepositoryList } from '../repositories/RepositoryList.tsx';
import { navigate, routeHref } from '../routing.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { SegmentedControl } from '../ui/SegmentedControl.tsx';
import { Tabs } from '../ui/Tabs.tsx';
import { DayPicker } from './DayPicker.tsx';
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
  /** The latest data. */
  trends: TrendsDataState;
  /** Repositories of the latest data; undefined until it is loaded. */
  currentById: ReadonlyMap<number, TrendingRepository> | undefined;
  /** Most recent first; empty without history. */
  pastDays: readonly string[];
  /** The past day on display; `null` for the latest. */
  pastDay: PastDay | null;
  /** `null` for the latest. */
  onDayChange: (day: string | null) => void;
  onReload: () => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  userState: UserState;
  actions: RepositoryActions;
};

export function RecommendationsPage(props: RecommendationsPageProps) {
  const { view, window, onWindowChange, trends, pastDays, pastDay, onDayChange, onReload } = props;
  const { onRefresh, isRefreshing } = props;
  const [suspectsOnly, setSuspectsOnly] = useState(false);
  const ranking = pastDay?.ranking ?? trends;
  return (
    <>
      <InstallHint />
      <VisuallyHidden as="h1">Trending repositories</VisuallyHidden>
      <Tabs label="View" tabs={VIEWS} value={view} onChange={navigate}>
        <div className={styles.toolbar}>
          <SegmentedControl label="Window" options={WINDOW_OPTIONS} value={window} onChange={onWindowChange} />
          {trends.status === 'ready' && (
            <div className={styles.data}>
              {pastDays.length > 0 && (
                <DayPicker
                  latestDay={trends.data.generatedAt.slice(0, 10)}
                  pastDays={pastDays}
                  value={pastDay?.day ?? null}
                  onChange={onDayChange}
                />
              )}
              {/* Not disabled while refreshing: that would drop the keyboard focus. */}
              <Button
                appearance="outline"
                variant="neutral"
                size="sm"
                className={styles.smallButton}
                aria-disabled={isRefreshing}
                onClick={onRefresh}
              >
                {isRefreshing ? 'Refreshing…' : 'Refresh'}
              </Button>
            </div>
          )}
          {window === '24h' && (
            <Text variant="body-small" color="secondary" className={styles.wide}>
              24h is the last complete GitHub day before the collection.
            </Text>
          )}
          {pastDay && (
            <Alert className={`${styles.wide} ${styles.pastDay}`}>
              <span>Past day: {formatDay(pastDay.day)}</span>
              <Button appearance="ghost" variant="info" size="sm" onClick={() => onDayChange(null)}>
                Back to latest
              </Button>
            </Alert>
          )}
        </div>
        {ranking.status === 'ready' ? (
          <Recommendations
            {...props}
            data={ranking.data}
            isStale={!pastDay && trends.status === 'ready' && trends.isStale}
            suspectsOnly={suspectsOnly}
            onSuspectsOnlyChange={setSuspectsOnly}
          />
        ) : pastDay ? (
          <PastDayStatus status={ranking.status} onRetry={pastDay.retry} />
        ) : (
          <TrendsStatus status={ranking.status} onReload={onReload} />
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
    <Text variant="caption" color="secondary">
      Collected on {date}
    </Text>
  );
}

function PastDayStatus({ status, onRetry }: { status: 'loading' | 'missing' | 'error'; onRetry: () => void }) {
  if (status === 'loading') return <Loading />;
  return (
    <EmptyState
      title={status === 'missing' ? 'This day is not available' : 'This day could not be loaded'}
      description={
        status === 'missing'
          ? 'Its ranking is no longer published. Choose another day or go back to the latest.'
          : 'Check your connection and try again, or go back to the latest.'
      }
      action={
        <Button appearance="outline" variant="neutral" onClick={onRetry}>
          Try again
        </Button>
      }
    />
  );
}

function Loading() {
  return (
    <Text role="status" color="secondary" align="center">
      Loading the trending repositories…
    </Text>
  );
}

function TrendsStatus({ status, onReload }: { status: 'loading' | 'missing' | 'error'; onReload: () => void }) {
  if (status === 'loading') return <Loading />;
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
  data,
  isStale,
  currentById,
  userState,
  actions,
  suspectsOnly,
  onSuspectsOnlyChange,
}: Pick<RecommendationsPageProps, 'view' | 'window' | 'currentById' | 'userState' | 'actions'> & {
  data: TrendsData;
  isStale: boolean;
  suspectsOnly: boolean;
  onSuspectsOnlyChange: (suspectsOnly: boolean) => void;
}) {
  const { generatedAt, repositories } = data;
  const { profile, saved, dismissed } = userState;
  const all = useMemo(
    () => (view === 'all' ? selectAll : selectForYou)(repositories, window, { profile, dismissed }),
    [view, repositories, window, profile, dismissed]
  );
  const unsuspected = useMemo(() => withoutSuspects(all), [all]);
  const suspects = useMemo(() => onlySuspects(all), [all]);
  const recommendations = suspectsOnly ? suspects : unsuspected;
  const suspectCount = suspects.length;
  const savedIds = useMemo(() => new Set(saved.map(({ id }) => id)), [saved]);

  const emptyState = () => {
    if (suspectsOnly) {
      return (
        <EmptyState
          title="No Suspect repository in this window"
          description="This view has no Suspect repository for this window and day. Back to all, or try another window."
        />
      );
    }
    if (all.length === 0) return <NoRecommendation view={view} profile={profile} />;
    return (
      <EmptyState
        title="Only Suspect repositories in this window"
        description="Their activity is unusual compared to their stars, so they are hidden. Show only Suspect repositories, or try another window."
      />
    );
  };

  return (
    <>
      <div className={styles.summary}>
        <div>
          {(suspectsOnly || all.length > 0) && (
            <Text role="status" variant="caption" color="secondary">
              {suspectsOnly
                ? `${formatCount(suspectCount, 'Suspect repository', 'Suspect repositories')} shown`
                : formatCount(unsuspected.length, 'repository', 'repositories') +
                  (suspectCount > 0 ? `, ${formatInteger(suspectCount)} Suspect hidden` : '')}
            </Text>
          )}
          <DataDate generatedAt={generatedAt} isStale={isStale} />
        </div>
        {(suspectsOnly || suspectCount > 0) && (
          <Button
            appearance="outline"
            variant="neutral"
            size="sm"
            iconLeft={suspectsOnly ? 'eye-off' : 'eye'}
            className={styles.smallButton}
            onClick={() => onSuspectsOnlyChange(!suspectsOnly)}
          >
            {suspectsOnly ? 'Back to all' : 'Show only Suspect'}
          </Button>
        )}
      </div>
      {recommendations.length === 0 ? (
        emptyState()
      ) : (
        <RepositoryList
          key={`${view} ${window} ${generatedAt.slice(0, 10)}`}
          label="Trending repositories, by descending Trend score"
          items={recommendations}
          getRepository={({ repository }) => repository}
        >
          {({ repository, trend }, index) => {
            const current = currentById?.get(repository.id);
            // Saved or dismissed from a past day, a repository keeps its latest known details.
            const target = current ?? repository;
            return (
              <RepositoryCard
                repository={repository}
                recommendation={{ rank: index + 1, trend, windowLabel: WINDOW_LABELS[window] }}
              >
                <SaveButton repository={target} actions={actions} isSaved={savedIds.has(repository.id)} />
                <RemovalButton iconLeft="eye-off" label="Dismiss" repository={target} onRemove={actions.dismiss} />
                {current && <ReadmeButton repository={current} actions={actions} />}
              </RepositoryCard>
            );
          }}
        </RepositoryList>
      )}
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
  return !hasTastes(profile) ? (
    <EmptyState
      title="Tell Trends what you like"
      description="Pick languages and topics to get the trending repositories that match your tastes."
      action={
        <Button as="a" href={routeHref('settings')}>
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
