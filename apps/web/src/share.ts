import type { ToastMessage } from './ui/Toast.tsx';

export type SharedLink = {
  /** Title of the native share sheet. */
  title: string;
  url: string;
  /** What the link leads to, for the messages: `owner/repo`, `this view`. */
  subject: string;
  /** Where the address can be found, when neither the share sheet nor the clipboard work. */
  fallbackHint: string;
};

/** Opens the native share sheet; without one, or when it fails, copies the link. Silent when the user cancels. */
export async function shareLink(
  { title, url, subject, fallbackHint }: SharedLink,
  showToast: (message: ToastMessage) => void
) {
  if ('share' in navigator) {
    try {
      await navigator.share({ title, url });
      return;
    } catch (error) {
      // Cancelled by the user, or a second tap while the sheet is already open.
      const { name } = error as DOMException;
      if (name === 'AbortError' || name === 'InvalidStateError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast({ text: `Link to ${subject} copied` });
  } catch {
    showToast({ text: `The link to ${subject} could not be shared nor copied. ${fallbackHint}` });
  }
}
