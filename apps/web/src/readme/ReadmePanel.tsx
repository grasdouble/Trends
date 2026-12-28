import { useCallback, useEffect, useState } from 'react';

import type { Repository } from '@grasdouble/trends_core';
import { Alert, Button, Stack, Text, useTheme } from '@grasdouble/lufa_design-system';

import type { ReadmeResult } from './fetch-readme.ts';
import { formatTime } from '../format.ts';
import { FlagAlert } from '../repositories/FlagReasons.tsx';
import { Dialog } from '../ui/Dialog.tsx';
import { Prose } from '../ui/Prose.tsx';
import { fetchReadme } from './fetch-readme.ts';
import { findSection, sanitizeReadme, SECTION_ATTRIBUTE } from './sanitize-readme.ts';

export type ReadmePanelProps = {
  repository: Repository;
  /** False once newer data has left the repository out while the panel was open: its flag may be out of date. */
  isCurrent: boolean;
  onClose: () => void;
};

export function ReadmePanel({ repository, isCurrent, onClose }: ReadmePanelProps) {
  const { fullName, url, flag } = repository;
  return (
    <Dialog
      placement="side"
      title={fullName}
      onClose={onClose}
      footer={
        <Button
          as="a"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          appearance="outline"
          variant="neutral"
          iconRight="external-link"
        >
          Open on GitHub
        </Button>
      }
    >
      <Stack>
        {flag && <FlagAlert flag={flag} />}
        {/* A Suspect repository must not get its links into the app: its README is not even requested. */}
        {flag?.level !== 'suspect' &&
          (isCurrent ? (
            <Readme key={fullName} fullName={fullName} />
          ) : (
            <Alert>This repository is no longer in the collected data. Read its README on GitHub.</Alert>
          ))}
      </Stack>
    </Dialog>
  );
}

function Readme({ fullName }: { fullName: string }) {
  const [result, setResult] = useState<ReadmeResult | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchReadme(fullName, controller.signal).then(setResult, () => {
      // Aborted: the panel no longer waits for this README.
    });
    return () => controller.abort();
  }, [fullName, attempt]);

  const retry = () => {
    setResult(null);
    setAttempt((count) => count + 1);
  };

  return result?.status === 'ready' ? (
    <ReadmeContent html={result.html} fullName={fullName} />
  ) : (
    <ReadmeStatus result={result} onRetry={retry} />
  );
}

function ReadmeStatus({
  result,
  onRetry,
}: {
  result: Exclude<ReadmeResult, { status: 'ready' }> | null;
  onRetry: () => void;
}) {
  if (!result) {
    return (
      <Text role="status" color="secondary">
        Loading the README…
      </Text>
    );
  }
  if (result.status === 'none') return <Alert>This repository has no README.</Alert>;
  return (
    <Stack align="start">
      <Alert variant="warning">{describeFailure(result)}</Alert>
      <Button appearance="outline" variant="neutral" onClick={onRetry}>
        Try again
      </Button>
    </Stack>
  );
}

function describeFailure(result: Exclude<ReadmeResult, { status: 'ready' | 'none' }>): string {
  switch (result.status) {
    case 'rate-limited':
      return `GitHub limits how many READMEs can be loaded per hour. Try again ${
        result.resetAt ? `after ${formatTime(result.resetAt)}` : 'later'
      }, or read it on GitHub.`;
    case 'offline':
      return 'GitHub could not be reached. Check your connection and try again.';
    case 'error':
      return 'GitHub could not provide this README. Try again later, or read it on GitHub.';
  }
}

function ReadmeContent({ html, fullName }: { html: string; fullName: string }) {
  const { effectiveMode } = useTheme();
  const colorScheme = effectiveMode === 'light' ? 'light' : 'dark';

  const fill = useCallback(
    (container: HTMLDivElement | null) => container?.replaceChildren(sanitizeReadme(html, { fullName, colorScheme })),
    [html, fullName, colorScheme]
  );

  return (
    <Prose
      ref={fill}
      onClick={(event) => {
        const link = (event.target as Element).closest(`a[${SECTION_ATTRIBUTE}]`);
        const section = link?.getAttribute(SECTION_ATTRIBUTE);
        if (!section || event.metaKey || event.ctrlKey || event.shiftKey) return;
        const target = findSection(event.currentTarget, section);
        if (!target) return;
        event.preventDefault();
        target.scrollIntoView();
      }}
    />
  );
}
