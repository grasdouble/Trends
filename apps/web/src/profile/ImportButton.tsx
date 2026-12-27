import { useRef, useState } from 'react';

import type { UserState } from '@grasdouble/trends_core';
import { Alert, Button, Text } from '@grasdouble/lufa_design-system';
import { importUserState, UserStateImportError } from '@grasdouble/trends_core';

import { formatCount } from '../format.ts';
import { userStateStore } from '../storage/storage.ts';
import { Dialog } from '../ui/Dialog.tsx';
import styles from './ImportButton.module.css';

export type ImportButtonProps = {
  /** What an import replaces. */
  userState: UserState;
  onImported: () => void;
};

export function ImportButton({ userState, onImported }: ImportButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [candidate, setCandidate] = useState<UserState | null>(null);

  const readFile = async (file: File) => {
    setError(null);
    try {
      setCandidate(importUserState(await file.text()));
    } catch (cause) {
      const reason = cause instanceof UserStateImportError ? cause.message : 'The file could not be read';
      setError(`${file.name} was not imported, nothing has changed. ${reason}.`);
    }
  };

  const confirm = (imported: UserState) => {
    userStateStore.replace(imported);
    setCandidate(null);
    onImported();
  };

  return (
    <div className={styles.import}>
      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Allows picking the same file again once fixed.
          event.target.value = '';
          if (file) void readFile(file);
        }}
      />
      <Button appearance="outline" variant="neutral" iconLeft="upload" onClick={() => inputRef.current?.click()}>
        Import a file
      </Button>
      {error && <Alert variant="error">{error}</Alert>}
      {candidate && (
        <Dialog
          placement="center"
          title="Replace your data?"
          onClose={() => setCandidate(null)}
          footer={
            <>
              <Button appearance="outline" variant="neutral" onClick={() => setCandidate(null)}>
                Cancel
              </Button>
              <Button variant="danger" onClick={() => confirm(candidate)}>
                Replace
              </Button>
            </>
          }
        >
          <Text>
            Your profile, {describe(userState)} will be replaced by the profile, {describe(candidate)} of the file. This
            cannot be undone: export your data first if you want to keep it.
          </Text>
        </Dialog>
      )}
    </div>
  );
}

function describe({ saved, dismissed }: UserState): string {
  return `${formatCount(saved.length, 'saved', 'saved')} and ${formatCount(dismissed.length, 'dismissed repository', 'dismissed repositories')}`;
}
