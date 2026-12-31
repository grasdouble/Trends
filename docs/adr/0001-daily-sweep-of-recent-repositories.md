# Find risers with a daily sweep of recent repositories

GitHub lists neither every rising repository nor who starred what, and `GITHUB_TOKEN` can only read about 1,000 star histories an hour. Once a day we therefore read the star count of every repository under 6 months old above a small threshold through GraphQL search, plus those 6 to 12 months old with at least 300 stars and a push in the last 7 days. We use the differences with the sweeps of the last week only to choose which histories to read. The published gains still come from the star history, because a difference of totals hides unstars, drifts with the schedule and knows nothing before the first sweep.

## Considered Options

- **Computing the gains from daily star counts**: no star history to read, but the usual week would take two months to build, and a missed run would leave a hole.
- **Public archives of GitHub events**: the main one no longer holds most stars, and the alternative weighs about 17 GB a day.
- **Several scheduled batches, or a second token**: batches would need to merge partial days, and GitHub forbids sharing tokens to exceed its limits. A single run waits for the hourly budget instead.
- **Publishing only once everything is measured**: simpler, but the site would lag about half an hour behind every morning. The collection therefore publishes twice, and the first data is marked as partial.
- **A single job that starts the first deployment as a separate run**: it keeps its turn between the two steps, but needs the permission to start workflows, and the first deployment is not visible in the run. Each step is therefore a job followed by a deployment job. With concurrency set on each job, another run could take the turn of the second step in between, so it is set on the whole workflow.
- **Sweeping repositories of every age**: about 35 minutes and 63,000 repositories, too close to the 40 minutes a sweep may take. Those 6 to 12 months old are the cheapest part of it: about 3,300 repositories and 2 minutes more.
- **Choosing on the last day only**: a single star snapshot is enough, but a repository that rose early in the week and slowed down since is never measured.
- **Choosing on the last week only**: repositories that started rising in the last day lose their place. Both therefore take turns.

## Consequences

- A collection typically takes about half an hour. It may wait for the API quota, and stops by itself after 150 minutes.
- For about half an hour a day the data is partial: it is never compared with, never kept as a past day, and does not count as the collection of the day.
- Repositories that only the sweep finds are not measured when they are Suspect: a wave of fake stars would otherwise take the places of real risers. The app therefore shows only some of the Suspect ones.
- The star counts of each complete sweep are kept for about a week on the `data` branch, about 0.5 MB each. Each one has its own file, which is never written again, so that git stores it once. It takes a week to compare with a whole one: until then, or after missed days, the oldest sweep of the week serves.
- A sweep that misses up to 5% of the repositories is still kept to compare the next ones with, unless the previous one is younger than 12 hours. Requiring all of them would let one unreadable query block the comparison forever. Its star counts are then marked as having gaps, as a repository missing from them may have had any number of stars.
- Repositories over a year old, and those over 6 months old with few stars or no recent push, are still only found by the searches, the trending page and the previous runs.
- There is far more to publish than a phone should download, so the published lists are capped.
