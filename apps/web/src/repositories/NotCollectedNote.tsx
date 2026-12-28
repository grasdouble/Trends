import { Text } from '@grasdouble/lufa_design-system';

/** For a repository known from its snapshot only, whose figures are out of date and therefore not shown. */
export function NotCollectedNote() {
  return (
    <Text variant="caption" color="secondary">
      No longer in the collected data: see its current figures on GitHub.
    </Text>
  );
}
