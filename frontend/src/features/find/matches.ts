// What a query finds, grouped by project and by database, each group in rank
// order (docs/design/find.md, "Ranking"). The type tabs and the open cards
// read this again without matching again (rows.ts).
import type { CardEntry, DashboardEntry, DatabaseEntry, FolderEntry, Prepared, QuestionEntry, TableEntry } from './indexModel';
import { matchScore, searchWords } from './matching';

/** Where the person is, from the address. */
export interface Here {
  dashboardId: number | null;
  folderId: number | null;
  databaseId: number | null;
}

/** A dashboard that matches, or holds cards that do. */
export interface Block {
  dashboard: DashboardEntry;
  /** Null when only cards matched: the dashboard is then drawn as their context. */
  own: number | null;
  /** The cards that matched, best first. */
  cards: CardEntry[];
}

export interface ProjectMatches {
  id: number;
  name: string;
  blocks: Block[];
  questions: QuestionEntry[];
  folders: FolderEntry[];
}

export interface DatabaseMatches {
  id: number;
  name: string;
  tables: TableEntry[];
  unavailable: boolean;
}

export interface Counts {
  all: number;
  dashboard: number;
  question: number;
  card: number;
  table: number;
  folder: number;
}

export interface Matches {
  words: string[];
  projects: ProjectMatches[];
  databases: DatabaseMatches[];
  counts: Counts;
}

// One collator for every comparison: `localeCompare` with a locale builds one each call.
const collator = new Intl.Collator('ar');

interface Ranked<T> {
  item: T;
  name: string;
  score: number;
  /** The dashboard on screen wins a tie. */
  open: boolean;
}

/** Best score, then the open dashboard, then the shorter name, then Arabic alphabetical order. */
function inRank<T>(ranked: Ranked<T>[]): T[] {
  ranked.sort(
    (a, b) => b.score - a.score || Number(b.open) - Number(a.open) || a.name.length - b.name.length || collator.compare(a.name, b.name),
  );
  return ranked.map((entry) => entry.item);
}

function ranked<T extends { name: string; folded: string }>(items: readonly T[], words: readonly string[]): Ranked<T>[] {
  const found: Ranked<T>[] = [];
  for (const item of items) {
    const score = matchScore(item.folded, words);
    if (score !== null) {
      found.push({ item, name: item.name, score, open: false });
    }
  }
  return found;
}

function matchBlock(dashboard: DashboardEntry, words: readonly string[], here: Here): Ranked<Block> | null {
  const own = matchScore(dashboard.folded, words);
  const cards = ranked(dashboard.cards, words);
  if (own === null && cards.length === 0) {
    return null;
  }
  const score = cards.reduce((best, card) => Math.max(best, card.score), own ?? 0);
  return { item: { dashboard, own, cards: inRank(cards) }, name: dashboard.name, score, open: dashboard.id === here.dashboardId };
}

function currentProject(prepared: Prepared, here: Here): number | null {
  const path =
    prepared.dashboards.find((dashboard) => dashboard.id === here.dashboardId)?.path ??
    prepared.folders.find((folder) => folder.id === here.folderId)?.path;
  return path?.[0]?.id ?? null;
}

/** The current one first, the others by name. */
function inGroupOrder<T extends { id: number; name: string }>(groups: T[], current: number | null): T[] {
  return groups.sort((a, b) => Number(b.id === current) - Number(a.id === current) || collator.compare(a.name, b.name));
}

function projectMatches(prepared: Prepared, words: readonly string[], here: Here): ProjectMatches[] {
  const groups = new Map<number, { id: number; name: string; blocks: Ranked<Block>[]; questions: QuestionEntry[]; folders: FolderEntry[] }>();
  const groupOf = (project: { id: number; name: string }) => {
    const group = groups.get(project.id) ?? { id: project.id, name: project.name, blocks: [], questions: [], folders: [] };
    groups.set(project.id, group);
    return group;
  };
  for (const dashboard of prepared.dashboards) {
    const block = matchBlock(dashboard, words, here);
    const project = dashboard.path[0];
    if (block !== null && project !== undefined) {
      groupOf(project).blocks.push(block);
    }
  }
  for (const question of inRank(ranked(prepared.questions, words))) {
    const project = question.path[0];
    if (project !== undefined) {
      groupOf(project).questions.push(question);
    }
  }
  for (const folder of inRank(ranked(prepared.folders, words))) {
    const project = folder.path[0];
    if (project !== undefined) {
      groupOf(project).folders.push(folder);
    }
  }
  const projects = [...groups.values()].map((group) => ({ ...group, blocks: inRank(group.blocks) }));
  return inGroupOrder(projects, currentProject(prepared, here));
}

function databaseMatches(databases: readonly DatabaseEntry[], words: readonly string[], here: Here): DatabaseMatches[] {
  const matched = databases.map((database) => ({
    id: database.id,
    name: database.name,
    tables: inRank(ranked(database.tables ?? [], words)),
    unavailable: database.tables === null,
  }));
  // An unread database comes last: its row retries, and must not be what Enter hits first.
  return inGroupOrder(matched, here.databaseId).sort((a, b) => Number(a.unavailable) - Number(b.unavailable));
}

function countMatches(projects: readonly ProjectMatches[], databases: readonly DatabaseMatches[]): Counts {
  const blocks = projects.flatMap((project) => project.blocks);
  const dashboard = blocks.filter((block) => block.own !== null).length;
  const card = blocks.reduce((sum, block) => sum + block.cards.length, 0);
  const question = projects.reduce((sum, project) => sum + project.questions.length, 0);
  const folder = projects.reduce((sum, project) => sum + project.folders.length, 0);
  const table = databases.reduce((sum, database) => sum + database.tables.length, 0);
  return { all: dashboard + question + card + folder + table, dashboard, question, card, table, folder };
}

/** Every match of the query. An empty one finds nothing. */
export function findMatches(prepared: Prepared, query: string, here: Here): Matches {
  const words = searchWords(query);
  const projects = words.length === 0 ? [] : projectMatches(prepared, words, here);
  const databases = words.length === 0 ? [] : databaseMatches(prepared.databases, words, here);
  return { words, projects, databases, counts: countMatches(projects, databases) };
}
