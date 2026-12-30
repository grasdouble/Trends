/** True for an existing day written as `YYYY-MM-DD`. */
export function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  // Some browsers turn February 30 into March 2.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}
