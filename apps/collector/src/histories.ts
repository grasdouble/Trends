import type { MeasuredRepository, StarWeek } from '@grasdouble/trends_core';
import { HISTORY_WEEKS } from '@grasdouble/trends_core';

import type { GitHubClient } from './github-client.ts';
import { RateLimitError } from './github-client.ts';
import { errorMessage, warn } from './log.ts';

const CONCURRENCY = 4;

/**
 * Fetches star histories in the given order, one request per repository, waiting for the next hour whenever the hourly
 * budget is exhausted. Repositories whose request fails are left out; once time runs out, so are all the remaining ones.
 */
export async function fetchHistories(
  github: GitHubClient,
  repositories: readonly MeasuredRepository['repository'][]
): Promise<MeasuredRepository[]> {
  const measured: MeasuredRepository[] = [];
  const failures: string[] = [];
  let next = 0;

  const work = async () => {
    for (let repository = repositories[next++]; repository; repository = repositories[next++]) {
      try {
        // By id, so that a rename does not cost a redirect.
        const path = `/repositories/${repository.id}/stargazers/history?per_page=${HISTORY_WEEKS}`;
        const history = await github.get<StarWeek[]>(path, { waitForReset: true });
        if (!Array.isArray(history)) throw new Error(`Unexpected response on ${path}`);
        measured.push({ repository, history });
      } catch (error) {
        if (error instanceof RateLimitError) {
          if (next < repositories.length) warn(`Star histories interrupted: ${error.message}`);
          next = repositories.length;
        }
        failures.push(errorMessage(error));
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, work));

  if (failures.length > 0) warn(`${failures.length} star histories failed, first error: ${failures[0]}`);
  const budget = github.hourlyBudget;
  if (budget) process.stdout.write(`REST requests left this hour: ${budget.remaining} of ${budget.limit}\n`);
  return measured;
}
