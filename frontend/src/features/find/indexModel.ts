// The index as the matching reads it: every name folded once, each dashboard
// with its folders and its cards. Worked out when the index arrives, so a
// keystroke only compares.
import type { SearchDatabase, SearchFolder, SearchIndex } from '../../api/search';
import type { ChartType } from '../../api/types';
import { foldName } from './matching';

interface Named {
  id: number;
  name: string;
  folded: string;
}

export interface FolderEntry extends Named {
  /** The folders on the way: its project first, itself last. Never empty. */
  path: readonly SearchFolder[];
  /** The dashboards in it and under it. */
  dashboards: number;
}

export interface CardEntry extends Named {
  chartType: ChartType;
}

export interface QuestionEntry extends Named {
  chartType: ChartType;
  /** The folders on the way to it: its project first, its own folder last. */
  path: readonly SearchFolder[];
}

export interface DashboardEntry extends Named {
  /** The folders on the way to it: its project first, its own folder last. */
  path: readonly SearchFolder[];
  /** In the order of the board. */
  cards: CardEntry[];
}

export interface TableEntry {
  name: string;
  folded: string;
  approxRows: number | null;
}

export interface DatabaseEntry {
  id: number;
  name: string;
  /** Null when the database could not be read. */
  tables: TableEntry[] | null;
}

export interface Prepared {
  folders: FolderEntry[];
  dashboards: DashboardEntry[];
  questions: QuestionEntry[];
  databases: DatabaseEntry[];
  /** Cards past the server's limit are not in the index. */
  truncated: boolean;
}

function named(id: number, name: string): Named {
  return { id, name, folded: foldName(name) };
}

// A parent comes before what is in it, so one pass gives every folder its path.
function folderEntries(folders: readonly SearchFolder[]): Map<number, FolderEntry> {
  const entries = new Map<number, FolderEntry>();
  for (const folder of folders) {
    const parent = folder.parent_id === null ? undefined : entries.get(folder.parent_id);
    entries.set(folder.id, { ...named(folder.id, folder.name), path: [...(parent?.path ?? []), folder], dashboards: 0 });
  }
  return entries;
}

function databaseEntry(database: SearchDatabase): DatabaseEntry {
  const tables = database.tables?.map((table) => ({ name: table.name, folded: foldName(table.name), approxRows: table.approx_rows })) ?? null;
  return { id: database.id, name: database.name, tables };
}

export function prepareIndex(index: SearchIndex): Prepared {
  const folders = folderEntries(index.folders);
  const dashboards = new Map<number, DashboardEntry>();
  for (const dashboard of index.dashboards) {
    const folder = folders.get(dashboard.folder_id);
    if (folder === undefined) {
      continue;
    }
    for (const above of folder.path) {
      const holder = folders.get(above.id);
      if (holder !== undefined) {
        holder.dashboards += 1;
      }
    }
    dashboards.set(dashboard.id, { ...named(dashboard.id, dashboard.title), path: folder.path, cards: [] });
  }
  for (const card of index.cards) {
    dashboards.get(card.dashboard_id)?.cards.push({ ...named(card.id, card.title), chartType: card.chart_type });
  }
  const questions = index.questions.flatMap((question): QuestionEntry[] => {
    const folder = folders.get(question.folder_id);
    return folder === undefined ? [] : [{ ...named(question.id, question.title), chartType: question.chart_type, path: folder.path }];
  });
  return {
    folders: [...folders.values()],
    dashboards: [...dashboards.values()],
    questions,
    databases: index.databases.map(databaseEntry),
    truncated: index.truncated,
  };
}
