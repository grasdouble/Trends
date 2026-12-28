/** Logs a warning, surfaced as an annotation when running in GitHub Actions. */
export function warn(message: string): void {
  console.warn(process.env.GITHUB_ACTIONS ? `::warning::${message}` : `Warning: ${message}`);
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Surfaced as an annotation too: expected, but worth knowing. */
export function notice(message: string): void {
  console.info(process.env.GITHUB_ACTIONS ? `::notice::${message}` : message);
}
