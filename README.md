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

Windows only count complete UTC days: the current day is never included.

Two views show the same ranking, always by descending trend score:

- **All**: every trending repository, minus your excluded languages and topics and the repositories you dismissed.
- **For you**: the part of All that matches at least one of your preferred languages or topics.

> [!NOTE]
> GitHub has no list of every rising repository. Each day the collector measures up to 900 candidates found through GitHub search, the [GitHub trending page](https://github.com/trending) and its previous runs, so some risers can be missed.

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
pnpm --filter @grasdouble/trends_web dev
```

The app reads `apps/web/public/data/trends.json`, which is not committed. Generate a small one with the [GitHub CLI](https://cli.github.com) and the collector:

```sh
GITHUB_TOKEN=$(gh auth token) node apps/collector/src/main.ts --out apps/web/public/data --limit 50
```

Without `--limit`, a run measures up to 900 repositories and uses about as many API requests.

| Command          | Purpose                   |
| ---------------- | ------------------------- |
| `pnpm lint`      | ESLint and Prettier check |
| `pnpm format`    | Format every file         |
| `pnpm typecheck` | TypeScript                |
| `pnpm test`      | Vitest                    |
| `pnpm build`     | Build the web app         |

## Architecture

| Path                               | Role                                                                  |
| ---------------------------------- | --------------------------------------------------------------------- |
| [`packages/core`](packages/core)   | Data contract, scoring, ranking and filtering. No network, no DOM     |
| [`apps/collector`](apps/collector) | Finds candidates, measures them, writes `trends.json` and `pool.json` |
| [`apps/web`](apps/web)             | React app, reads `trends.json`                                        |

The [Collect](.github/workflows/collect.yml) workflow runs every day. It stores its results on the `data` branch, then deploys the site. A push to `main` also [deploys](.github/workflows/deploy.yml) the site, with the latest data.

To stop reading the GitHub trending page, set `useTrendingPage` to `false` in [`settings.ts`](apps/collector/src/settings.ts).

## One-time repository setup

1. Make the repository public. GitHub Pages is not available for private repositories on every plan.
2. In **Settings → Pages**, set the source to **GitHub Actions**. Do this before the first push to `main`, or re-run the Deploy workflow afterwards.
3. At the DNS provider of `grasdouble.fr`, add a `CNAME` record from `trends` to `grasdouble.github.io`.
4. In **Settings → Pages**, set the custom domain to `trends.grasdouble.fr`, then enable **Enforce HTTPS** once the certificate is issued.
5. If installation fails with a 403 in GitHub Actions, open the settings of each `@grasdouble/lufa_*` package and give this repository read access under **Manage Actions access**.
6. If `main` or `data` is protected by a ruleset, let GitHub Actions push to it. The daily job commits to `data`, and pushes an empty commit to `main` after 30 days without activity, because GitHub disables scheduled workflows after 60.
7. Run the **Collect** workflow once from the **Actions** tab. It creates the `data` branch and deploys the site with its first data.
