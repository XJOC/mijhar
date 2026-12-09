/** The editor keeps the suggested values of this many columns, the oldest leaving first. */
export const VALUE_CACHE_COLUMNS = 20;

/** A new map with the column's values added as the newest entry; the one it was given is not changed. */
export function rememberValues(cache: Map<string, string[]>, key: string, values: string[]): Map<string, string[]> {
  const next = new Map(cache);
  next.delete(key);
  next.set(key, values);
  while (next.size > VALUE_CACHE_COLUMNS) {
    const oldest = next.keys().next();
    if (oldest.done === true) {
      break;
    }
    next.delete(oldest.value);
  }
  return next;
}
