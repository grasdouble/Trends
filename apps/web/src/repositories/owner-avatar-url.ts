/** GitHub serves the avatar of a user or an organization at `github.com/<owner>.png`, redirecting to the image. */
export function ownerAvatarUrl(fullName: string): string {
  const [owner] = fullName.split('/');
  return `https://github.com/${encodeURIComponent(owner ?? '')}.png?size=80`;
}
