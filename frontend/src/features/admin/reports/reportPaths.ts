export const REPORTS_PATH = '/settings/reports';

/** The list with one report selected. */
export function reportPath(id: number, rest = ''): string {
  return `${REPORTS_PATH}/${String(id)}${rest}`;
}
