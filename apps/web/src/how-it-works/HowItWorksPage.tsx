import type { ReactNode } from 'react';
import { useEffect, useId, useRef } from 'react';

import { Alert } from '@grasdouble/lufa_design-system';
import {
  computeTrendScore,
  DAY_CLOSED_AFTER_HOURS,
  EMERGING_THRESHOLDS,
  FLAG_THRESHOLDS,
  GAIN_FLOORS,
  MIN_SCORED_STARS,
  POOL_LIMIT,
  PUBLISHED_LIMITS,
  SUSPECT_OTHER_SIGNALS,
  SWEEP_LIMIT,
  SWEEP_RECENT_PUSH_DAYS,
  SWEEP_TIERS,
  TREND_WINDOWS,
  USUAL_WEEKS,
  WINDOW_DAYS,
} from '@grasdouble/trends_core';

import type { HowItWorksSection } from '../routing.ts';
import { formatAcceleration, formatInteger, formatScore, WINDOW_LABELS } from '../format.ts';
import { closeHowItWorks, HOW_IT_WORKS_SECTIONS, howItWorksHref, redirect } from '../routing.ts';
import { Dialog } from '../ui/Dialog.tsx';
import { Prose } from '../ui/Prose.tsx';
import styles from './HowItWorksPage.module.css';

const TITLES: Readonly<Record<HowItWorksSection, string>> = {
  collection: 'Where the repositories come from',
  'trend-score': 'Trend score',
  views: 'All and For you',
  'rank-change': 'Rank change',
  emerging: 'Emerging and acceleration',
  'unusual-activity': 'Suspect and Caution',
};

const CONTENTS: Readonly<Record<HowItWorksSection, () => ReactNode>> = {
  collection: Collection,
  'trend-score': TrendScore,
  views: Views,
  'rank-change': RankChange,
  emerging: Emerging,
  'unusual-activity': UnusualActivity,
};

/** Same gain, different sizes. */
const EXAMPLE = { gain: 200, small: 400, large: 40_000 };

export type HowItWorksPageProps = {
  /** Where to start reading; null for the start of the page. */
  section: HowItWorksSection | null;
  /** The messages of the app. */
  toast: ReactNode;
};

/** Explains the ranking and the levels, over the page it was opened from. Its figures are those of the core package. */
export function HowItWorksPage({ section, toast }: HowItWorksPageProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const idPrefix = useId();

  const showSection = (target: HowItWorksSection) => {
    const element = contentRef.current?.querySelector<HTMLElement>(`[data-section="${target}"]`);
    element?.scrollIntoView();
    // For the keyboard and the screen readers to go on from there.
    element?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (section) showSection(section);
  }, [section]);

  return (
    <Dialog placement="side" title="How it works" onClose={closeHowItWorks} overlay={toast}>
      <Prose ref={contentRef}>
        <p>How Trends ranks repositories, and why some of them are Suspect or Caution.</p>
        <nav aria-label="Contents" className={styles.contents}>
          <ul className={styles.links}>
            {HOW_IT_WORKS_SECTIONS.map((target) => (
              <li key={target}>
                <a
                  href={howItWorksHref(target)}
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                    // Not one more entry in the history: going back leaves the page.
                    redirect(howItWorksHref(target));
                    showSection(target);
                  }}
                >
                  {TITLES[target]}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        {HOW_IT_WORKS_SECTIONS.map((name) => {
          const Content = CONTENTS[name];
          const titleId = `${idPrefix}${name}`;
          return (
            <section key={name} data-section={name} aria-labelledby={titleId} tabIndex={-1} className={styles.section}>
              <h3 id={titleId}>{TITLES[name]}</h3>
              <Content />
            </section>
          );
        })}
      </Prose>
    </Dialog>
  );
}

function Collection() {
  return (
    <>
      <p>
        GitHub has no list of every rising repository. Once a day, Trends gathers candidates from two sources, then
        reads their public figures:
      </p>
      <ul>
        <li>
          Up to {formatInteger(POOL_LIMIT)} repositories of any age, from GitHub search, the GitHub trending page and
          its previous collections.
        </li>
        <li>
          Up to {formatInteger(SWEEP_LIMIT)} more recent ones. Trends compares the stars of the repositories below with
          those they had the day before and up to a week before, and picks the ones that seem to rise the fastest.
        </li>
      </ul>
      <table>
        <thead>
          <tr>
            <th scope="col">Created</th>
            <th scope="col">Last push</th>
            <th scope="col">Minimum stars</th>
          </tr>
        </thead>
        <tbody>
          {SWEEP_TIERS.map(({ minAgeDays, maxAgeDays, minStars, lastPush }) => (
            <tr key={`${minAgeDays} ${lastPush}`}>
              <th scope="row">
                {minAgeDays === 0 ? `Up to ${maxAgeDays} days ago` : `${minAgeDays} to ${maxAgeDays} days ago`}
              </th>
              <td>
                {lastPush ? `${lastPush === 'recent' ? 'Within' : 'More than'} ${SWEEP_RECENT_PUSH_DAYS} days` : 'Any'}
              </td>
              <td className={styles.number}>{formatInteger(minStars)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        <strong>Some rising repositories can be missed</strong>: one that is not among the candidates is not measured,
        however fast it rises.
      </p>
      <p>
        The first group is published a few minutes into the collection, as soon as it is measured, and the second one
        joins it typically about half an hour later. Until then the list is shorter, no rank change is shown, and the
        repositories you saved keep the figures of the last complete collection.
      </p>
      <p>
        Trends keeps the best {formatInteger(PUBLISHED_LIMITS.trending)} trending repositories, by their best rank in
        any window, and the {formatInteger(PUBLISHED_LIMITS.emerging)} Emerging ones with the highest acceleration.
        Suspect repositories come on top and never take the place of another one.
      </p>
      <p>
        Only complete days count, never the current one. They are the days of GitHub, which follow US Pacific time:
        Trends counts a day from {String(DAY_CLOSED_AFTER_HOURS).padStart(2, '0')}:00 UTC on the next day. The figures
        can therefore differ from what GitHub shows right now.
      </p>
    </>
  );
}

function TrendScore() {
  const { gain, small, large } = EXAMPLE;
  const calculation = (starsAtStart: number) => (
    <span className={styles.calculation}>
      {formatInteger(gain)} ÷ √{formatInteger(Math.max(starsAtStart, MIN_SCORED_STARS))} ={' '}
      <strong>{formatScore(computeTrendScore(gain, starsAtStart))}</strong>
    </span>
  );
  return (
    <>
      <p>The Trend score tells how fast the stars of a repository rise relative to its size:</p>
      <p className={styles.formula}>
        Trend score = stars gained in the window ÷ square root of the stars at the start of the window
      </p>
      <p>
        A repository that started with fewer than {formatInteger(MIN_SCORED_STARS)} stars counts as having{' '}
        {formatInteger(MIN_SCORED_STARS)}, so that a tiny one does not get a huge score from a few stars.
      </p>
      <p>For example, two repositories gain {formatInteger(gain)} stars in the same window:</p>
      <ul>
        <li>
          One started with {formatInteger(small)} stars: {calculation(small)}
        </li>
        <li>
          The other started with {formatInteger(large)} stars: {calculation(large)}
        </li>
      </ul>
      <p>The higher score ranks first. To be trending in a window, a repository must also gain enough stars in it:</p>
      <table>
        <thead>
          <tr>
            <th scope="col">Window</th>
            <th scope="col">Complete days</th>
            <th scope="col">Minimum gain</th>
          </tr>
        </thead>
        <tbody>
          {TREND_WINDOWS.map((window) => (
            <tr key={window}>
              <th scope="row">{WINDOW_LABELS[window]}</th>
              <td className={styles.number}>{WINDOW_DAYS[window]}</td>
              <td className={styles.number}>{formatInteger(GAIN_FLOORS[window])} stars</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Views() {
  return (
    <>
      <p>Both views rank trending repositories by descending Trend score.</p>
      <ul>
        <li>
          <strong>All</strong> has every trending repository that Trends keeps, minus your excluded languages and topics
          and the repositories you dismissed.
        </li>
        <li>
          <strong>For you</strong> is the part of All that matches at least one of your preferred languages or topics.
        </li>
      </ul>
      <p>
        Your tastes choose what For you shows, but never change a Trend score. Search and filters only narrow a view:
        each repository keeps the rank it has in the whole view.
      </p>
    </>
  );
}

function RankChange() {
  return (
    <p>
      Next to its rank, a repository shows how many ranks it gained or lost since the previous published day, in the
      same view and window. New means that it was not in that ranking, not that the repository is recent. Your current
      profile and dismissed repositories apply to both days.
    </p>
  );
}

function Emerging() {
  const { maxStarsAtStart, minAgeDays, minUsual, minAcceleration } = EMERGING_THRESHOLDS;
  const recentDays = WINDOW_DAYS['7d'];
  return (
    <>
      <p>
        Emerging lists small repositories that gain stars much faster than they usually do, even too few to be trending.
        It compares each one with its own past:
      </p>
      <p className={styles.formula}>
        Acceleration = stars gained in the last {recentDays} complete days ÷ stars gained in a usual week
      </p>
      <p>
        The usual week is the median of up to {USUAL_WEEKS} weeks before, counting only full weeks since the repository
        was created. It counts as at least {formatInteger(minUsual)} stars. A repository is Emerging when all of these
        are true:
      </p>
      <ul>
        <li>
          It had fewer than {formatInteger(maxStarsAtStart)} stars {recentDays} days ago.
        </li>
        <li>It was created at least {minAgeDays} days ago.</li>
        <li>Its acceleration is at least {formatAcceleration(minAcceleration)}.</li>
      </ul>
      <p>
        The view is sorted by descending acceleration. Your exclusions and dismissed repositories apply to it, but your
        tastes do not.
      </p>
    </>
  );
}

function UnusualActivity() {
  const { forksPer1000Stars, contributionsPer1000Stars, watchersPer1000Stars, ownerAgeDays } = FLAG_THRESHOLDS;
  return (
    <>
      <p>
        Stars usually come with forks, issues, pull requests and watchers. Trends compares these public counters with
        the stars of each repository.
      </p>
      <Alert>
        A level is an automatic estimate from public counters. It proves nothing about a repository or its owner, and
        says nothing about the safety of its code.
      </Alert>
      <h4>Signals</h4>
      <ul>
        <li>
          <strong>Few forks</strong>: fewer than {forksPer1000Stars} per 1,000 stars.
        </li>
        <li>
          <strong>Few issues and pull requests</strong>: fewer than {contributionsPer1000Stars} per 1,000 stars, open or
          closed. Ignored when issues are disabled.
        </li>
        <li>
          <strong>Few watchers</strong>: fewer than {watchersPer1000Stars} per 1,000 stars.
        </li>
        <li>
          <strong>New owner</strong>: a personal account created less than {ownerAgeDays} days before the repository.
        </li>
      </ul>
      <h4>Suspect</h4>
      <p>Few forks and at least {SUSPECT_OTHER_SIGNALS} other signals. A Suspect repository:</p>
      <ul>
        <li>is hidden from All, For you and Emerging, unless you choose to show only Suspect ones;</li>
        <li>does not have its README, its website nor a Share button shown in Trends;</li>
        <li>is never listed among similar repositories;</li>
        <li>
          is among the first to leave the candidates when there are too many, so it can stop being measured. One that
          only the comparison of recent repositories finds is not measured at all, unless it was in Trends before.
        </li>
      </ul>
      <h4>Caution</h4>
      <p>
        Either few forks and at least one other signal, but not enough of them for Suspect, or enough forks but both few
        issues and pull requests and few watchers. A Caution repository stays visible, with a warning. Nothing else
        changes.
      </p>
      <h4>What a level does not say</h4>
      <p>
        Neither level changes the Trend score nor the acceleration. Ordinary projects can get one, such as a new
        personal project or a repository that people read rather than fork. A repository without a level is not
        guaranteed to be usual either: these counters do not tell everything.
      </p>
    </>
  );
}
