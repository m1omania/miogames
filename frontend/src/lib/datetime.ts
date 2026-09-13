/** Parse API datetime: naive ISO is treated as UTC (common with SQLite). */
export function parseApiDate(value: string): Date {
  const trimmed = value.trim();
  if (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed) &&
    !/[zZ]|[+-]\d{2}:\d{2}$/.test(trimmed)
  ) {
    return new Date(`${trimmed}Z`);
  }
  return new Date(trimmed);
}

/** Format for UI in the viewer's local timezone. */
export function formatLocalDateTime(
  value: string | null | undefined,
  options?: Intl.DateTimeFormatOptions,
): string | null {
  if (!value) return null;
  const date = parseApiDate(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    ...options,
  }).format(date);
}
