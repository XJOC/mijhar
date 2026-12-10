import type { FilterValues } from '../../api/types';

/** The question's page, with the filter values a board holds: its filters of the same name read them. */
export function questionPath(id: number, values: FilterValues = {}): string {
  const params = new URLSearchParams();
  for (const [name, list] of Object.entries(values)) {
    for (const value of list) {
      params.append(name, value);
    }
  }
  const query = params.toString();
  return `/questions/${String(id)}${query === '' ? '' : `?${query}`}`;
}
