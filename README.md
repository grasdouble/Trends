# Trends

Find the public GitHub repositories that are rising right now, relative to their size, and filter them by your tastes.

**[trends.grasdouble.fr](https://trends.grasdouble.fr)** is a static web app: no account, no backend. A daily GitHub Actions job computes the data, and your profile, saved and dismissed repositories stay in your browser. You can export and import them as a file.

## How trending is computed

For each repository, Trends reads the daily star counts from the GitHub API and measures the stars gained over a window:

$$\text{Trend score} = \frac{\text{stars gained}}{\sqrt{\max(\text{stars at the start of the window},\ 100)}}$$

A small repository gaining 200 stars therefore ranks above a huge one gaining as many. To be trending in a window, a repository must also gain a minimum number of stars:

| Window | Minimum gain |
| ------ | ------------ |
| 24h    | 20           |
| 7d     | 50           |
| 14d    | 80           |
| 30d    | 150          |

Windows only count complete days: the current day is never included. GitHub's days follow US Pacific time, so a day is complete at 08:00 UTC in winter and 07:00 UTC in summer. Trends counts it from 09:00 UTC.

The app explains all of this on its **How it works** page, with the thresholds it really uses. Open it from the settings, from the name of the score on a card, or from **Why?** in the reasons of a [level](#unusual-activity-compared-to-stars). Going back returns to where you were.

Two views show this ranking, always by descending trend score:

- **All**: every trending repository of the data, minus your excluded languages and topics and the repositories you dismissed.
- **For you**: the part of All that matches at least one of your preferred languages or topics.

Trends opens on All. Once you add languages or topics to your tastes, it opens on For you. A third view, [Emerging](#emerging), has its own rule and never opens by itself.

To narrow a view, search the names, descriptions and topics of its repositories, or tap the languages and topics on the cards. These filters add up and never change your profile by themselves. Tap the name of an active filter to add it to your tastes or to exclude it; excluding also removes the filter, and you can undo it. Each repository keeps the rank it has in the whole view.

You can also go back to the ranking of any day collected in the last 90 days, or in Emerging to those collected since that view exists. Your current tastes, exclusions and dismissed repositories apply to it, and so does the latest known level of [unusual activity](#unusual-activity-compared-to-stars) of each repository.

Next to its rank, each repository shows how many ranks it gained or lost since the previous published day, or that it was not in that ranking. The comparison uses the same view and window, and your current profile and dismissed repositories for both days. Search and filters do not change it. There is none without an earlier day, nor when you show only Suspect repositories.

Each card also shows:

- **Star curve**: the new stars of each of the last 30 complete days, with the days of the window highlighted, or the last 7 in Emerging.
- **Facts**: age, license, last push and website, as they were when the data was collected. The website of a [Suspect](#unusual-activity-compared-to-stars) repository is not shown.

Saved and dismissed repositories have them too, as long as they are in the current data. Saved ones then also show how many stars they gained or lost since you saved them.

A button switches between cards and a compact list, with one row per repository showing its rank, language, trend score (or acceleration in Emerging) and stars gained. Tap a row to open its full card. This choice stays on your device.

On a touch screen, you can also swipe a repository of All, For you or Emerging, as a card or as a row: to the right to save it, to the left to dismiss it. Its background changes color once you have gone far enough, and a message lets you undo it. Swiping an already saved repository to the right changes nothing. Swipes that start at the edge of the screen are left to your phone.

The address of the page holds the view, the window and the past day if any (Emerging has no window), the search and the filters, so you can bookmark or share what you see. It never holds your profile nor your saved and dismissed repositories, and opening a link does not change your default window. The same For you link shows each person their own tastes. Without an address bar, as in an installed app, the Share view button shares this same link.

> [!NOTE]
> GitHub has no list of every rising repository, so some risers can be missed. See [where the repositories come from](#where-the-repositories-come-from).

## Where the repositories come from

Each day, the collector measures two groups of candidates:

- **Up to 900 repositories of any age**, found through GitHub search, the [GitHub trending page](https://github.com/trending) and its previous runs.
- **Up to 2,200 more, found by a sweep** of the repositories under a year old. It reads the star counts of all those listed below, compares them with the sweeps of the last week, and picks the ones that seem to rise the fastest, over the last day or over the whole week.

| Created             | Last push            | Minimum stars |
| ------------------- | -------------------- | ------------- |
| Under 30 days ago   | Any                  | 50            |
| 30 to 180 days ago  | Within 7 days        | 50            |
| 30 to 180 days ago  | More than 7 days ago | 100           |
| 180 to 365 days ago | Within 7 days        | 300           |

[Suspect](#unusual-activity-compared-to-stars) repositories that only the sweep finds are not measured: the next ones take their places. One that was trending or Emerging before is measured a last time, so that its level is known.

The sweep only chooses what to measure: the gains and scores always come from GitHub's own daily star history.

The first group is published a few minutes into the collection, as soon as it is measured, and the second one joins it typically about half an hour later. Until then the data is partial: the list is shorter, no rank change is shown, and the repositories that are still missing keep the figures of the last complete collection on their page and among the saved and dismissed ones. A sweep is only compared with the next ones when it reached its end with at least 95% of the repositories GitHub counts. When it fails, the first group and what the previous sweeps found make the collection of the day.

The app then receives the best 1,000 trending repositories, by their best rank in any window, and the 500 Emerging ones with the highest acceleration. [Suspect](#unusual-activity-compared-to-stars) repositories come on top and never take the place of another one.

## Repository page

Tap the name of a repository to open its page over the list, or the GitHub icon next to it to open it on GitHub. The page shows:

- Its description, all its topics and, if any, the reasons of its [level](#unusual-activity-compared-to-stars).
- The stars gained on each of the last 30 complete days, with the gain and the trend score of each window. Point at a day of the chart, tap it, slide a finger to it or use the arrow keys to see its date and its new stars. A window where it is not trending has no score. An [Emerging](#emerging) repository also has its acceleration.
- Its forks, watchers, latest release, license, dates and website, and how many issues and pull requests it ever had, open or closed.
- Its README, only when you ask for it: GitHub limits how many can be loaded per hour.
- Up to 5 similar repositories of the current data, last: those that share the most topics, then those in the same language. Suspect repositories, your exclusions and the ones you dismissed are left out.

You can save or dismiss the repository from there. Its Share button shares the address of the page, with the past day it was opened from if any, while the one on a card shares the repository on GitHub.

Close the page with its button, Escape or a tap beside it, or by swiping it to the right on a touch screen: the list is as you left it. Wide code blocks and tables scroll sideways first. Going back in your browser or on your phone closes it too, or returns to the previous repository if you opened a similar one. A link to a page opens it over the default view.

A repository that is no longer in the current data only shows what Trends kept when you saved or dismissed it, with a link to GitHub. Opened from a past day, the page keeps the figures of that day.

## Emerging

Emerging lists small repositories that suddenly gain stars much faster than they usually do, even when they gain too few to be trending. It compares each repository with its own past:

$$\text{Acceleration} = \frac{\text{stars gained in the last 7 complete days}}{\max(\text{usual week},\ 10)}$$

The usual week is the median of the stars gained in each of the 8 weeks before. Only full weeks since the creation of the repository count, so that a young repository with steady stars is not mistaken for an accelerating one. A repository is Emerging when all of these are true:

- It had fewer than 1,000 stars 7 days ago.
- It was created at least 30 days ago.
- Its acceleration is at least 2.

The view is sorted by descending acceleration, shown as ×3.1 next to the usual week. It has past days, but no window nor rank change. Your exclusions and dismissed repositories apply to it, but your tastes do not. Search, filters and [Suspect](#unusual-activity-compared-to-stars) repositories work as in the other views.

A repository can be both trending and Emerging. One that is only Emerging never appears in All nor For you.

## Unusual activity compared to stars

Stars usually come with forks, issues, pull requests and watchers. Trends compares them with the current stars of each repository, using these signals:

- **Few forks**: fewer than 10 per 1,000 stars.
- **Few issues and pull requests**: fewer than 5 per 1,000 stars, open or closed. Ignored when issues are disabled.
- **Few watchers**: fewer than 0.5 per 1,000 stars.
- **New owner**: a personal account created less than 30 days before the repository.

| Level   | Rule                                                                                               | Effect                                                                                                    |
| ------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Suspect | Few forks and at least two other signals                                                           | Hidden from All, For you and Emerging unless you show only them, README and website not shown, not shared |
| Caution | Few forks and exactly one other signal, or enough forks but few issues, pull requests and watchers | Visible, with a warning                                                                                   |

Neither level changes the trend score nor the acceleration. Suspect repositories are the first to leave the candidates when there are too many, and those that only the [sweep](#where-the-repositories-come-from) finds are not measured. On a card, tap the icon of the level to read its reasons.

> [!IMPORTANT]
> A level describes public counters. It proves nothing about a repository or its owner, and says nothing about the safety of its code. Honest projects can get one, such as new personal projects or repositories that people read rather than fork. Unusual repositories can also get none, because GitHub no longer shows who starred a repository and the other counters can be inflated too. A saved repository that is no longer in the collected data keeps the level it had when you saved it, and Trends does not show its README.

The project vocabulary is defined in the [glossary](GLOSSARY.md).

## Local development

You need [Node.js](https://nodejs.org) and [pnpm](https://pnpm.io), in the versions listed in [`.tool-versions`](.tool-versions).

The [Lufa Design System](https://github.com/grasdouble/Lufa-Design-System) is published on GitHub Packages, which requires a token even for public packages. Create a [classic personal access token](https://github.com/settings/tokens) with the `read:packages` scope and add it to your **user** configuration, never to this repository:

```sh
pnpm config set --location=user //npm.pkg.github.com/:_authToken YOUR_TOKEN
```

Then install and start the web app:

```sh
pnpm install
pnpm dev
```

The app reads `apps/web/public/data`, which is not committed. To use the production data, get it from the `data` branch of `origin` with:

```sh
pnpm data
```

It fetches the latest `trends.json`, the past days, `pool.json` and the star counts of the last week in `stars/`, so that a local collection starts from the same candidate pool and the same star counts as production. It replaces any data you collected locally. Without network access or without a `data` branch, it fails or publishes nothing, and leaves your local data as it is.

`pnpm dev` only starts the app and never touches the data.

Past days are optional: without `apps/web/public/data/days`, the app only shows the latest data. To collect a small set of data yourself instead, use the [GitHub CLI](https://cli.github.com) and the collector:

```sh
GITHUB_TOKEN=$(gh auth token) node apps/collector/src/main.ts --out apps/web/public/data --limit 50
```

`--limit` accepts up to 900 repositories and skips the sweep. Without it, a run does both steps of production, which `--step candidates` and `--step sweep` run one at a time: about 3,100 API requests for the star histories and 500 GraphQL ones. It waits whenever the hourly budget of the token is exhausted.

| Command          | Purpose                   |
| ---------------- | ------------------------- |
| `pnpm lint`      | ESLint and Prettier check |
| `pnpm format`    | Format every file         |
| `pnpm typecheck` | TypeScript                |
| `pnpm test`      | Vitest                    |
| `pnpm build`     | Build the web app         |

## Architecture

| Path                               | Role                                                                                                                              |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| [`packages/core`](packages/core)   | Data contract, scoring, ranking, Emerging rule and filtering. No network, no DOM                                                  |
| [`apps/collector`](apps/collector) | Finds candidates, measures them, writes `trends.json`, `pool.json` and `stars/`. Also publishes the `data` branch for the web app |
| [`apps/web`](apps/web)             | React app, reads `trends.json`                                                                                                    |

The [Collect](.github/workflows/collect.yml) workflow is triggered every day by an external scheduler, which calls its `workflow_dispatch` endpoint with `only_if_needed`. The setup is in [docs/external-trigger](docs/external-trigger/README.md). GitHub's own schedule, at 12:47 and 15:47 UTC, is only a fallback, since GitHub can delay or drop scheduled runs. A run with `only_if_needed` or a scheduled one only collects when the day's data is still missing, and waits for a collection in progress to end first. A collection typically takes about half an hour, but it may wait for the API quota: `GITHUB_TOKEN` allows 1,000 requests an hour, and each measured repository takes one. It stops by itself after 150 minutes and publishes what it has.

A collection stores its results on the `data` branch and deploys the site twice: with the usual candidates first, marked as partial (`isPartial`), then with those of the sweep. Both deployments belong to the same run, but nothing waits for the first one, so its failure stops neither the collection nor the second deployment. A run keeps its turn until its last deployment, so another one cannot start in between. Partial data does not count as the collection of the day: if the run stops there, the next run collects again. **Re-run failed jobs** can resume a failed sweep within an hour of the first data; after that, use **Re-run all jobs**. Each deployment derives the daily rankings of the last 90 days from the history of that branch: one file per UTC day, from the last complete run of that day. A day that stayed partial is left out, so ranks are never compared with it. The branch also holds the star counts of the sweeps of about a week, one file each in `stars/`, which are never deployed. A push to `main` also [deploys](.github/workflows/deploy.yml) the site, with the latest data.

To stop reading the GitHub trending page, set `useTrendingPage` to `false` in [`settings.ts`](apps/collector/src/settings.ts).

## One-time repository setup

1. Make the repository public. GitHub Pages is not available for private repositories on every plan.
2. In **Settings → Pages**, set the source to **GitHub Actions**. Do this before the first push to `main`, or re-run the Deploy workflow afterwards.
3. At the DNS provider of `grasdouble.fr`, add a `CNAME` record from `trends` to `grasdouble.github.io`.
4. In **Settings → Pages**, set the custom domain to `trends.grasdouble.fr`, then enable **Enforce HTTPS** once the certificate is issued.
5. If installation fails with a 403 in GitHub Actions, open the settings of each `@grasdouble/lufa_*` package and give this repository read access under **Manage Actions access**.
6. If `main` or `data` is protected by a ruleset, let GitHub Actions push to it. The daily job commits to `data`, and pushes an empty commit to `main` after 30 days without activity, because GitHub disables scheduled workflows after 60.
7. Run the **Collect** workflow once from the **Actions** tab. It creates the `data` branch and deploys the site with its first data.
