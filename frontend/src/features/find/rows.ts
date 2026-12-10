// The matches as the rows of one type tab: location first, so a card sits
// under its dashboard and a table under its database.
import type { ChartType } from '../../api/types';
import { pathName } from '../workspace/treeModel';
import type { FolderEntry, QuestionEntry } from './indexModel';
import type { Block, DatabaseMatches, Matches, ProjectMatches } from './matches';

export const FIND_TABS = ['all', 'dashboard', 'question', 'card', 'table', 'folder'] as const;
export type FindTab = (typeof FIND_TABS)[number];

/** A dashboard shows this many of its matching cards until its "more" row is opened. */
export const NESTED_CARDS = 4;
/** The rows drawn at most; a longer list says to type more. An opened dashboard adds up to as many again. */
export const ROW_LIMIT = 100;

export type Row =
  | { kind: 'dashboard'; key: string; id: number; name: string; location: string; context: boolean }
  | { kind: 'card'; key: string; id: number; dashboardId: number; dashboardName: string; name: string; chartType: ChartType; last: boolean }
  | { kind: 'more'; key: string; dashboardId: number; count: number }
  | { kind: 'question'; key: string; id: number; name: string; location: string; chartType: ChartType }
  | { kind: 'folder'; key: string; id: number; name: string; location: string; project: boolean; dashboards: number }
  /** A recently opened table says its database and carries no row count; a found one is the other way round. */
  | { kind: 'table'; key: string; databaseId: number; name: string; location?: string; approxRows?: number | null }
  /** A database that could not be read: choosing the row asks for the index again. */
  | { kind: 'unavailable'; key: string; name: string };

export interface RowGroup {
  key: string;
  kind: 'project' | 'database';
  name: string;
  rows: Row[];
}

/** The tabs a Tab key walks: "all", and every other with something in it. */
export function nextTab(shown: readonly FindTab[], counts: Record<FindTab, number>, current: FindTab, step: 1 | -1): FindTab {
  const live = shown.filter((tab) => tab === 'all' || counts[tab] > 0);
  const at = live.indexOf(current);
  return at < 0 ? 'all' : (live[(at + step + live.length) % live.length] ?? 'all');
}

export interface Listing {
  groups: RowGroup[];
  /** The rows of every group in the order the arrows walk them. */
  rows: Row[];
  /** Rows past the limit were left out. */
  cut: boolean;
}

function blockRows(block: Block, tab: FindTab, expanded: ReadonlySet<number>): Row[] {
  const { dashboard, own, cards } = block;
  if ((tab === 'dashboard' && own === null) || (tab === 'card' && cards.length === 0)) {
    return [];
  }
  const head: Row = {
    kind: 'dashboard',
    key: `d${String(dashboard.id)}`,
    id: dashboard.id,
    name: dashboard.name,
    location: pathName(dashboard.path.slice(1)),
    context: own === null || tab === 'card',
  };
  if (tab === 'dashboard') {
    return [head];
  }
  const shown = expanded.has(dashboard.id) ? cards : cards.slice(0, NESTED_CARDS);
  const rest = cards.length - shown.length;
  const nested = shown.map((card, index): Row => ({
    kind: 'card',
    key: `c${String(card.id)}`,
    id: card.id,
    dashboardId: dashboard.id,
    dashboardName: dashboard.name,
    name: card.name,
    chartType: card.chartType,
    last: rest === 0 && index === shown.length - 1,
  }));
  const more: Row[] = rest === 0 ? [] : [{ kind: 'more', key: `m${String(dashboard.id)}`, dashboardId: dashboard.id, count: rest }];
  return [head, ...nested, ...more];
}

function questionRow(question: QuestionEntry): Row {
  return {
    kind: 'question',
    key: `q${String(question.id)}`,
    id: question.id,
    name: question.name,
    location: pathName(question.path.slice(1)),
    chartType: question.chartType,
  };
}

function folderRow(folder: FolderEntry): Row {
  return {
    kind: 'folder',
    key: `f${String(folder.id)}`,
    id: folder.id,
    name: folder.name,
    // The group names the project, so the place starts under it.
    location: pathName(folder.path.slice(1, -1)),
    project: folder.path.length === 1,
    dashboards: folder.dashboards,
  };
}

function projectGroup(project: ProjectMatches, tab: FindTab, expanded: ReadonlySet<number>): RowGroup {
  const blocks = tab === 'all' || tab === 'dashboard' || tab === 'card' ? project.blocks : [];
  const questions = tab === 'all' || tab === 'question' ? project.questions : [];
  const folders = tab === 'all' || tab === 'folder' ? project.folders : [];
  return {
    key: `p${String(project.id)}`,
    kind: 'project',
    name: project.name,
    rows: [...blocks.flatMap((block) => blockRows(block, tab, expanded)), ...questions.map(questionRow), ...folders.map(folderRow)],
  };
}

function databaseGroup(database: DatabaseMatches, tab: FindTab): RowGroup {
  const listed = tab === 'all' || tab === 'table';
  const rows = (listed ? database.tables : []).map((table): Row => ({
    kind: 'table',
    key: `t${String(database.id)}:${table.name}`,
    databaseId: database.id,
    name: table.name,
    approxRows: table.approxRows,
  }));
  if (listed && database.unavailable) {
    rows.push({ kind: 'unavailable', key: `u${String(database.id)}`, name: database.name });
  }
  return { key: `db${String(database.id)}`, kind: 'database', name: database.name, rows };
}

/** How far the opened dashboards lift the limit: by what they revealed, up to one limit each. */
function rowLimit(matches: Matches, expanded: ReadonlySet<number>): number {
  return matches.projects
    .flatMap((project) => project.blocks)
    .filter((block) => expanded.has(block.dashboard.id))
    .reduce((limit, block) => limit + Math.min(Math.max(block.cards.length - NESTED_CARDS, 0), ROW_LIMIT), ROW_LIMIT);
}

/** A block cut short still closes its connector. */
function closed(rows: Row[]): Row[] {
  const tail = rows.at(-1);
  return tail?.kind === 'card' ? [...rows.slice(0, -1), { ...tail, last: true }] : rows;
}

export function listRows(matches: Matches, tab: FindTab, expanded: ReadonlySet<number>): Listing {
  const all = [
    ...matches.projects.map((project) => projectGroup(project, tab, expanded)),
    ...matches.databases.map((database) => databaseGroup(database, tab)),
  ];
  let room = rowLimit(matches, expanded);
  let cut = false;
  const groups: RowGroup[] = [];
  for (const group of all) {
    const rows = closed(group.rows.slice(0, room));
    cut ||= rows.length < group.rows.length;
    room -= rows.length;
    if (rows.length > 0) {
      groups.push({ ...group, rows });
    }
  }
  return { groups, rows: groups.flatMap((group) => group.rows), cut };
}
