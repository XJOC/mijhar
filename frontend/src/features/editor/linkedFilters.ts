import type { SourceKind, WorkspaceDatabase } from '../../api/types';
import { authorable } from '../questions/access';
import type { FilterDraft } from './filterInput';

export interface LinkAccess {
  databases: readonly WorkspaceDatabase[];
  blocked: boolean;
}

// A conservative hint for the menu only. The server parses both complete queries,
// checks the columns and permissions, and alone constructs the bound query.
const ID = /[\p{L}_][\p{L}\p{N}_$]*|`(?:[^`\p{Cc}]|``)+`|"(?:[^"\p{Cc}]|"")+"|\[[^\]\p{Cc}]+\]/u.source;
const LIST = new RegExp(
  String.raw`^select\s+distinct\s+(${ID})(?:\s*,\s*(${ID}))?\s+from\s+(${ID})\s+` +
  String.raw`where\s+(${ID})\s+is\s+not\s+null\s+order\s+by\s+(${ID})(?:\s+asc)?\s*;?$`,
  'iu',
);

function identifier(token: string, kind: SourceKind) {
  if (token.startsWith('`')) return kind === 'postgres' ? '' : token.slice(1, -1).replaceAll('``', '`');
  if (token.startsWith('[')) return kind === 'sqlite' ? token.slice(1, -1) : '';
  const name = token.startsWith('"') ? token.slice(1, -1).replaceAll('""', '"') : token;
  if (kind === 'postgres' && new TextEncoder().encode(name).length > 63) return '';
  if (token.startsWith('"')) return kind === 'mysql' ? '' : name;
  return kind === 'postgres' ? token.toLowerCase() : token;
}

function sqliteName(name: string) {
  return name.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
}

function source(draft: FilterDraft, kind: SourceKind) {
  if (draft.kept || draft.source !== 'query' || draft.kind !== 'text' || draft.multiple) return;
  const sql = draft.querySql.trim();
  if (sql.includes('{{') || sql.includes('[[')) return;
  const match = LIST.exec(sql);
  if (!match) return;
  const [, column, label, from, required, order] = match;
  if (!column || !from || column !== required || column !== order) return;
  const key = identifier(column, kind);
  const table = identifier(from, kind);
  if (!key.trim() || !table.trim() || (label && !identifier(label, kind).trim())) return;
  if (kind === 'sqlite') return { table: sqliteName(table), key: sqliteName(key) };
  return { table, key: kind === 'postgres' ? key : key.toLowerCase() };
}

export function filterLabel(draft: FilterDraft): string {
  return draft.label.trim() || draft.name.trim();
}

export function filterTitles(drafts: readonly FilterDraft[]) {
  const labels = new Map<string, number>();
  for (const item of drafts) {
    const label = filterLabel(item);
    labels.set(label, (labels.get(label) ?? 0) + 1);
  }
  return (item: FilterDraft) => {
    const title = filterLabel(item);
    const name = item.name.trim();
    return !item.kept && name && labels.get(title) !== 1 ? `${title} (${name})` : title;
  };
}

export function linkedChild(drafts: readonly FilterDraft[], index: number): number {
  const name = drafts[index]?.name.trim();
  return name ? drafts.findIndex((item, at) => at !== index && item.dependsOn === name) : -1;
}

export function parentChoices(drafts: readonly FilterDraft[], index: number, access: LinkAccess) {
  const child = drafts[index];
  if (!child || access.blocked || drafts.some((item, at) => at !== index && item.dependsOn !== undefined)) return [];
  const db = access.databases.find((item) => item.id === child.queryProjectId);
  if (!db?.is_active || db.builder_only || !authorable(db)) return [];
  const own = source(child, db.kind);
  if (!own) return [];
  const names = new Map<string, number>();
  for (const draft of drafts) {
    const name = draft.name.trim();
    names.set(name, (names.get(name) ?? 0) + 1);
  }
  const unique = (item: FilterDraft) => item.name.trim() !== '' && names.get(item.name.trim()) === 1;
  if (!unique(child)) return [];
  const parents = drafts.filter((item, at) => {
    if (at === index || !unique(item) || item.queryProjectId !== db.id) return false;
    const other = source(item, db.kind);
    return other?.table === own.table && other.key !== own.key;
  });
  const title = filterTitles([...parents, child]);
  return parents.map((item) => ({ name: item.name.trim(), label: title(item) }));
}

/** Without dashboard access (including a question), a link is never a valid edit. */
export function linkProblem(drafts: readonly FilterDraft[], access?: LinkAccess): number | undefined {
  const index = drafts.findIndex((draft) => draft.dependsOn !== undefined);
  const child = drafts[index];
  if (!child) return;
  if (!access || drafts.some((item, at) => at !== index && item.dependsOn !== undefined)) return index;
  if (child.kept) {
    // A redacted pair is carried through intact. Its SQL is unavailable here.
    const parent = drafts.find((item) => item !== child && item.kept?.name === child.dependsOn);
    return parent && child.kept.depends_on === child.dependsOn ? undefined : index;
  }
  return parentChoices(drafts, index, access).some((item) => item.name === child.dependsOn) ? undefined : index;
}

export function linkEditor(drafts: readonly FilterDraft[], selected: number, access: LinkAccess) {
  const problem = linkProblem(drafts, access);
  const own = drafts[selected]?.dependsOn !== undefined;
  const child = drafts[own ? selected : linkedChild(drafts, selected)];
  const parent = child && drafts.find((draft) => draft.name.trim() === child.dependsOn);
  const pair = child && parent && !child.kept && !parent.kept && problem === undefined ? { parent, child } : undefined;
  return {
    problem, pair, member: child !== undefined, blocked: access.blocked,
    databases: access.databases.filter((db) => db.is_active && !db.builder_only && authorable(db)),
    taken: !child && drafts.some((draft) => draft.dependsOn !== undefined),
    choices: parentChoices(drafts, selected, access),
  };
}

export type LinkEditor = ReturnType<typeof linkEditor> & { focus?: 'invalid' | 'unlink' };
