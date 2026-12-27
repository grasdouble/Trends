import type { UserState } from '@grasdouble/trends_core';
import { exportUserState } from '@grasdouble/trends_core';

export function downloadUserState(userState: UserState) {
  download(`trends-${new Date().toISOString().slice(0, 10)}.json`, exportUserState(userState));
}

export function downloadUnreadable(raw: string) {
  download('trends-unreadable-data.txt', raw);
}

function download(fileName: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Safari reads the blob after the click has returned.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
