// A project's map packs its folders in order on five columns (four at 1240px and
// below, three at 1060px, one on phones). A folder takes as many columns as it
// has dashboards, so short folders share a row and the page has no half-empty
// strips (DESIGN.md, Navigation). The classes are literal so Tailwind finds them.
const SPAN = ['col-span-1', 'col-span-2', 'col-span-3', 'col-span-4', 'col-span-5'] as const;
const SPAN_SHEET = ['max-sheet:col-span-1', 'max-sheet:col-span-2', 'max-sheet:col-span-3', 'max-sheet:col-span-4'] as const;
const SPAN_MID = ['max-[1060px]:col-span-1', 'max-[1060px]:col-span-2', 'max-[1060px]:col-span-3'] as const;
const COLS = ['grid-cols-1', 'grid-cols-2', 'grid-cols-3', 'grid-cols-4', 'grid-cols-5'] as const;
const COLS_SHEET = ['max-sheet:grid-cols-1', 'max-sheet:grid-cols-2', 'max-sheet:grid-cols-3', 'max-sheet:grid-cols-4'] as const;
const COLS_MID = ['max-[1060px]:grid-cols-1', 'max-[1060px]:grid-cols-2', 'max-[1060px]:grid-cols-3'] as const;

/** The columns of the page's grid: five, then four, three and one. */
export const MAP_COLUMNS = 'grid-cols-5 max-sheet:grid-cols-4 max-[1060px]:grid-cols-3 max-phone:grid-cols-1';

/**
 * A folder's own page: its dashboards and its questions stand on the same columns, each wide enough for a name and
 * when it changed.
 */
export const LIST_COLUMNS = 'grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))]';

/** An empty folder takes two columns, enough for its message. */
export const EMPTY_FOLDER_SPAN = 2;

function pick<T extends readonly string[]>(list: T, wanted: number): string {
  const index = Math.min(Math.max(Math.trunc(wanted), 1), list.length) - 1;
  return list[index] ?? '';
}

/**
 * The classes of a folder's section on the page grid. A folder being renamed,
 * confirmed for deletion or given a new dashboard takes the whole row.
 */
export function folderSpan(dashboards: number, busy: boolean): string {
  if (busy) {
    return 'col-span-full';
  }
  const want = dashboards === 0 ? EMPTY_FOLDER_SPAN : dashboards;
  return `${pick(SPAN, want)} ${pick(SPAN_SHEET, want)} ${pick(SPAN_MID, want)} max-phone:col-span-1`;
}

/** The columns of the tile grid inside a folder, matching what its section was given. */
export function folderColumns(dashboards: number, busy: boolean): string {
  if (busy) {
    return MAP_COLUMNS;
  }
  const want = dashboards === 0 ? EMPTY_FOLDER_SPAN : dashboards;
  return `${pick(COLS, want)} ${pick(COLS_SHEET, want)} ${pick(COLS_MID, want)} max-phone:grid-cols-1`;
}
