import type { BuilderDef } from '../../api/builder';
import { hasTable } from './defOps';
import { generateSql, type SqlLine } from './generate';

/** The SQL a question writes; a question with no table writes none, which holds the save back. */
export function builderSql(def: BuilderDef): string {
  return hasTable(def) ? generateSql(def).sql : '';
}

export function builderLines(def: BuilderDef): SqlLine[] {
  return hasTable(def) ? generateSql(def).lines : [];
}
