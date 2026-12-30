# External trigger

GitHub's `schedule` event can delay or drop runs. This setup lets a server you control start a workflow on time through the `workflow_dispatch` REST endpoint. GitHub's own `schedule` stays in the workflow as a fallback.

## Token

Create a fine-grained personal access token, not a classic one:

1. Resource owner: the account that owns the repository.
2. Repository access: **Only select repositories**, and select only that repository.
3. Permissions: **Actions**, **Read and write**. Metadata read is added automatically.
4. Expiration: set one, for example 90 days.

To renew, create a new token with the same settings, replace the token file, then delete the old token.

## Server layout

```text
/home/<user>/github-triggers/        mode 0700
├── trigger.sh                       mode 0600, run with sh
└── <name>.token                     mode 0600, the token alone, one per token name
```

Keep the folder outside any directory served by a web server.

```sh
mkdir -m 700 /home/<user>/github-triggers
umask 077 && cp trigger.sh /home/<user>/github-triggers/trigger.sh
umask 077 && printf '%s' 'PASTE_THE_TOKEN' > /home/<user>/github-triggers/<name>.token
```

## Cron

Usage: `trigger.sh <owner/repo> <workflow file> <token name> [inputs JSON]`.

The workflow must declare the inputs you pass. This repository's `collect.yml` declares `only_if_needed`:

```cron
17 10,11 * * * sh /home/<user>/github-triggers/trigger.sh <owner>/<repo> <workflow>.yml <name> '{"only_if_needed":true}'
```

Cron mails any output, so you get an e-mail only when `curl` fails (`-fsS` prints nothing on success).

### Choosing the hours

The run must happen after 09:00 UTC. Trends counts a day as complete from then, and a call before it sees yesterday's data as current, so it skips when that data exists. Two slots an hour apart cover both seasons when the server uses Europe/Paris time:

- winter (UTC+1): 10:17 is 09:17 UTC, the first run collects;
- summer (UTC+2): 10:17 is 08:17 UTC and skips, 11:17 is 09:17 UTC and collects.

To check the server time zone, add a temporary line, wait one minute, then remove the line and the file:

```cron
* * * * * date -u > /home/<user>/date-check.txt; date >> /home/<user>/date-check.txt
```

## Another repository

Its workflow needs a `workflow_dispatch` trigger on `main`. Pass only the inputs that workflow declares, or leave out the fourth argument. Use one token per repository.

## `only_if_needed`

With `"only_if_needed": true`, the workflow's guard skips the run when the day's data already exists. Without it, or with `false`, a manual dispatch always collects. Scheduled runs of the same workflow behave like `only_if_needed`.
