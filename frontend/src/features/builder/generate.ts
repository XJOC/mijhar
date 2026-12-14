import { COMPARISONS } from '../../api/builder';
import type { BuilderBreakdown, BuilderDef, BuilderMeasure } from '../../api/builder';
import { conditionParts } from './conditionSql';
import { isResultRef } from './refs';
import { bucketSql, columnSql, measureColumnSql, quoteName } from './sqlText';

/** The choice in the question that wrote a line of SQL, so the editor can light the two together. */
export type SqlSource =
  | { kind: 'table' }
  | { kind: 'join'; index: number }
  | { kind: 'condition'; index: number }
  | { kind: 'breakdown'; index: number }
  | { kind: 'measure'; index: number }
  | { kind: 'column'; index: number }
  | { kind: 'sort'; index: number }
  | { kind: 'limit' };

export interface SqlLine {
  text: string;
  /** null for a line no choice wrote, such as `WHERE 1 = 1`. */
  source: SqlSource | null;
}

export interface GeneratedSql {
  /** The lines joined by a line break, with no `;` at the end. */
  sql: string;
  /** One entry per line of `sql`, in order. */
  lines: SqlLine[];
}

interface Item {
  text: string;
  source: SqlSource;
}

/** A list of items under a keyword, one per line, the later ones aligned under the first. */
function listLines(keyword: string, items: Item[]): SqlLine[] {
  const indent = ' '.repeat(keyword.length + 1);
  return items.map((item, position) => {
    const comma = position + 1 < items.length ? ',' : '';
    const lead = position === 0 ? `${keyword} ` : indent;
    return { text: `${lead}${item.text}${comma}`, source: item.source };
  });
}

function breakdownSql(def: BuilderDef, breakdown: BuilderBreakdown): string {
  const column = columnSql(def, breakdown.column);
  if (def.bin_width) return `FLOOR(${column} / ${String(def.bin_width)}) * ${String(def.bin_width)}`;
  return breakdown.bucket === null ? column : bucketSql(breakdown.bucket, column);
}

function measureSql(def: BuilderDef, measure: BuilderMeasure): string {
  const group = def.breakdowns[0];
  const value = aggregateSql(def, measure);
  if (def.running && group && (measure.fn === 'sum' || measure.fn === 'count')) {
    const desc = def.sort.some((s) => isResultRef(s.by) && s.by.result === group.as && s.dir === 'desc');
    return `SUM(${value}) OVER (ORDER BY ${breakdownSql(def, group)} ${desc ? 'DESC' : 'ASC'} ROWS UNBOUNDED PRECEDING)`;
  }
  return value;
}

function aggregateSql(def: BuilderDef, measure: BuilderMeasure): string {
  if (measure.fn === 'count') {
    return 'COUNT(*)';
  }
  const column = measureColumnSql(def, measure.column);
  return measure.fn === 'distinct' ? `COUNT(DISTINCT ${column})` : `${measure.fn.toUpperCase()}(${column})`;
}

function rowItems(def: BuilderDef): Item[] {
  if (def.columns.length === 0) {
    return [{ text: `${quoteName(def.table)}.*`, source: { kind: 'table' } }];
  }
  return def.columns.map((ref, index) => {
    const alias = 'computed' in ref ? ` AS ${quoteName(ref.computed)}` : '';
    return { text: `${columnSql(def, ref)}${alias}`, source: { kind: 'column', index } };
  });
}

function selectItems(def: BuilderDef): Item[] {
  if (def.breakdowns.length + def.measures.length === 0) {
    return rowItems(def);
  }
  return [
    ...def.breakdowns.map((b, index): Item => ({
      text: `${breakdownSql(def, b)} AS ${quoteName(b.as)}`,
      source: { kind: 'breakdown', index },
    })),
    ...def.measures.map((m, index): Item => ({
      text: `${measureSql(def, m)} AS ${quoteName(m.as)}`,
      source: { kind: 'measure', index },
    })),
  ];
}

function joinLines(def: BuilderDef): SqlLine[] {
  return def.joins.map((join, index) => {
    const kind = join.kind === 'right_outer' ? 'RIGHT OUTER' : join.kind.toUpperCase();
    const on = [join, ...(join.and ?? [])]
      .map((pair) => {
        const left = `${quoteName(join.from)}.${quoteName(pair.column)}`;
        const right = `${quoteName(join.table)}.${quoteName(pair.ref_column)}`;
        return !pair.comparison || pair.comparison === 'eq' ? `${right} = ${left}` : `${left} ${COMPARISONS[pair.comparison]} ${right}`;
      })
      .join(' AND ');
    return { text: `${kind} JOIN ${quoteName(join.table)} ON ${on}`, source: { kind: 'join', index } };
  });
}

/** Fixed conditions first, in order, then the blocks that wait for a filter value. */
function whereLines(def: BuilderDef): SqlLine[] {
  const fixed: Item[] = [];
  const optional: Item[] = [];
  def.conditions.forEach((condition, index) => {
    const parts = conditionParts(def, condition);
    const source: SqlSource = { kind: 'condition', index };
    if (def.any_of && parts.fixed.length) fixed.push({ text: `(${parts.fixed.join(' AND ')})`, source });
    else fixed.push(...parts.fixed.map((text) => ({ text, source })));
    optional.push(...parts.optional.map((text) => ({ text, source })));
  });
  if (def.any_of && fixed[0]) {
    const source = fixed[0].source;
    const group = fixed.splice(0, def.any_of);
    fixed.unshift({ text: `(${group.map((item) => item.text).join(' OR ')})`, source });
  }
  if (fixed.length + optional.length === 0) {
    return [];
  }
  // A block starts with AND, so it needs a condition before it.
  const lines: SqlLine[] =
    fixed.length > 0
      ? fixed.map((item, position) => ({ text: `${position === 0 ? 'WHERE' : '  AND'} ${item.text}`, source: item.source }))
      : [{ text: 'WHERE 1 = 1', source: null }];
  return [...lines, ...optional.map((item): SqlLine => ({ text: `  ${item.text}`, source: item.source }))];
}

function orderItems(def: BuilderDef): Item[] {
  return def.sort.map((sort, index) => {
    const target = isResultRef(sort.by) ? quoteName(sort.by.result) : columnSql(def, sort.by);
    return { text: `${target} ${sort.dir === 'desc' ? 'DESC' : 'ASC'}`, source: { kind: 'sort', index } };
  });
}

function sourceLines(def: BuilderDef): SqlLine[] {
  const table = quoteName(def.table);
  const source = { kind: 'table' } as const;
  if (!def.source) return [{ text: `FROM ${table}`, source }];
  return [
    { text: 'FROM (', source },
    ...generateSql(def.source).lines.map(({ text }) => ({ text: `  ${text}`, source })),
    { text: `) AS ${table}`, source },
  ];
}

/** SQL for MySQL and MariaDB from a question, one clause per line in a fixed order (PROJECT_PLAN section 8). */
export function generateSql(def: BuilderDef): GeneratedSql {
  const groups = def.breakdowns.map((b, index): Item => ({ text: breakdownSql(def, b), source: { kind: 'breakdown', index } }));
  const lines: SqlLine[] = [
    ...listLines('SELECT', selectItems(def)),
    ...sourceLines(def),
    ...joinLines(def),
    ...whereLines(def),
    ...listLines('GROUP BY', groups),
    ...listLines('ORDER BY', orderItems(def)),
  ];
  if (def.limit !== null) {
    lines.push({ text: `LIMIT ${String(def.limit)}`, source: { kind: 'limit' } });
  }
  return { sql: lines.map((line) => line.text).join('\n'), lines };
}
