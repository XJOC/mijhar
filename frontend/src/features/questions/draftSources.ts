import type { SourceKind, WorkspaceDatabase } from '../../api/types';

export interface DraftSource {
  name: string | null;
  engine: SourceKind;
}

export type DraftSelections = ReadonlyMap<string | null, number>;

export function validDraftName(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && [...value].length <= 60
    && !/^\p{White_Space}|\p{White_Space}$|[\p{Cc}\p{Cs}]/u.test(value);
}

function engine(value: unknown): value is SourceKind {
  return value === 'mysql' || value === 'postgres' || value === 'sqlite';
}

export function draftSources(
  version: 1 | 2, root: unknown, questions: Record<string, unknown>[],
): DraftSource[] | null {
  if (version === 1) {
    return engine(root) && questions.every((q) => q.source === undefined && q.engine === undefined)
      ? [{ name: null, engine: root }]
      : null;
  }
  if (root !== undefined) return null;
  const sources = new Map<string, SourceKind>();
  for (const q of questions) {
    if (!validDraftName(q.source) || !engine(q.engine)) return null;
    const previous = sources.get(q.source);
    if (previous !== undefined && previous !== q.engine) return null;
    sources.set(q.source, q.engine);
  }
  return [...sources].map(([name, kind]) => ({ name, engine: kind }));
}

export function databaseChoices(source: DraftSource, databases: WorkspaceDatabase[], selected: DraftSelections) {
  const used = new Set([...selected].filter(([name]) => name !== source.name).map(([, id]) => id));
  return databases.filter((db) => db.kind === source.engine && db.is_active && !db.builder_only && !used.has(db.id));
}

export function selectedDatabase(source: DraftSource, databases: WorkspaceDatabase[], selected: DraftSelections) {
  return databaseChoices(source, databases, selected).find((db) => db.id === selected.get(source.name));
}
