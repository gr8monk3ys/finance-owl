/**
 * The server's calendar day at `date`, as `YYYY-MM-DD`: the shape of the date columns.
 *
 * `toISOString().slice(0, 10)` gives the UTC day instead, which is a different day for part
 * of every day unless the server runs in UTC.
 */
export function calendarDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}
