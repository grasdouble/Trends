import { Alert, Button } from '@grasdouble/lufa_design-system';

import type { UserStateProblem } from './user-state-store.ts';
import { downloadUnreadable } from '../profile/user-state-file.ts';
import { userStateStore } from './storage.ts';
import styles from './UserStateProblemBanner.module.css';

export function UserStateProblemBanner({ problem }: { problem: UserStateProblem }) {
  if (problem.kind === 'not-saved') {
    return (
      <Alert variant="error" className={styles.banner}>
        <span>
          Your latest changes could not be stored in this browser and will be lost when you close Trends. Its storage
          may be full or blocked. Try again, or export your data from the settings.
        </span>
        <Button size="sm" appearance="outline" variant="danger" onClick={userStateStore.sync}>
          Try again
        </Button>
      </Alert>
    );
  }
  return (
    <Alert variant="error" className={styles.banner}>
      <span>
        Your stored data could not be read ({problem.reason}). It has been left untouched, so your changes are not kept
        for now. Download it if you want to repair it, then start over or import a file in the settings.
      </span>
      <div className={styles.buttons}>
        <Button size="sm" appearance="outline" variant="danger" onClick={() => downloadUnreadable(problem.raw)}>
          Download it
        </Button>
        <Button size="sm" variant="danger" onClick={userStateStore.discardUnreadable}>
          Erase it and start over
        </Button>
      </div>
    </Alert>
  );
}
