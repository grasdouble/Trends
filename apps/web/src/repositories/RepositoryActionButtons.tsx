import type { Repository } from '@grasdouble/trends_core';
import { Button } from '@grasdouble/lufa_design-system';

import type { RepositoryActions } from './repository-actions.ts';
import { ShareIcon } from '../ui/ShareIcon.tsx';

type ActionButtonProps = {
  repository: Repository;
  actions: RepositoryActions;
};

export function SaveButton({
  repository,
  actions,
  isSaved,
  savedOn,
}: ActionButtonProps & {
  isSaved: boolean;
  /** Day of the stars, when they are not the current ones. */
  savedOn?: string;
}) {
  return isSaved ? (
    <Button
      size="sm"
      iconLeft="check"
      aria-label={`Saved: remove ${repository.fullName}`}
      onClick={() => actions.unsave(repository)}
    >
      Saved
    </Button>
  ) : (
    <Button
      appearance="outline"
      variant="neutral"
      size="sm"
      iconLeft="heart"
      aria-label={`Save ${repository.fullName}`}
      onClick={() => actions.save(repository, savedOn)}
    >
      Save
    </Button>
  );
}

/** Only for a repository of the current data: the flag of a snapshot may be out of date. */
export function ReadmeButton({ repository, actions }: ActionButtonProps) {
  return (
    <Button
      appearance="outline"
      variant="neutral"
      size="sm"
      iconLeft="eye"
      aria-label={`README of ${repository.fullName}`}
      onClick={() => actions.openReadme(repository)}
    >
      README
    </Button>
  );
}

export function ShareButton({ repository, actions }: ActionButtonProps) {
  return (
    <Button
      appearance="ghost"
      variant="neutral"
      size="sm"
      title="Share"
      aria-label={`Share ${repository.fullName}`}
      onClick={() => actions.share(repository)}
    >
      <ShareIcon />
    </Button>
  );
}

/** Button that takes its repository out of the list on display. */
export function RemovalButton({
  iconLeft,
  label,
  repository,
  onRemove,
}: {
  iconLeft: 'eye-off' | 'plus' | 'x';
  label: string;
  repository: Repository;
  onRemove: (repository: Repository) => void;
}) {
  return (
    <Button
      appearance="outline"
      variant="neutral"
      size="sm"
      iconLeft={iconLeft}
      aria-label={`${label} ${repository.fullName}`}
      onClick={(event) => {
        focusNeighbor(event.currentTarget);
        onRemove(repository);
      }}
    >
      {label}
    </Button>
  );
}

/** The button is about to disappear: hands the focus over to the next repository, or to the page. */
function focusNeighbor(button: HTMLElement) {
  const item = button.closest('ol > li');
  const neighbor = item?.nextElementSibling ?? item?.previousElementSibling;
  const target = neighbor?.querySelector<HTMLElement>('h2 a') ?? document.querySelector('main');
  target?.focus({ preventScroll: true });
}
