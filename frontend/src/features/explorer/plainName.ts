import type { DisplayName } from '../builder/labels';

/** A name as one string, for a place that cannot hold markup such as an <option>. */
export function plainName(name: DisplayName): string {
  return name.original === null ? name.text : `${name.text} (${name.original})`;
}
