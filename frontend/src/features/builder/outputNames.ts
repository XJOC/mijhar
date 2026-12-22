import type { BuilderBreakdown, BuilderDef, BuilderMeasure, ColumnRef } from '../../api/builder';
import type { TableColumn, VisualConfig } from '../../api/types';
import { t } from '../../i18n';
import { columnLabel, type LabelIndex } from './labels';
import { fnWord } from './MeasurePanels';
import { isComputedRef } from './refs';

// The server's cap on a column's label.
const LABEL_LIMIT = 80;

function columnWords(ref: ColumnRef, labels: LabelIndex): string {
  return isComputedRef(ref) ? ref.computed : (columnLabel(labels, ref.table, ref.name) ?? ref.name);
}

export function measureWords(measure: BuilderMeasure, labels: LabelIndex): string {
  return measure.fn === 'count' ? fnWord('count') : `${fnWord(measure.fn)} ${columnWords(measure.column, labels)}`;
}

export function breakdownWords(breakdown: BuilderBreakdown, labels: LabelIndex): string {
  const name = columnWords(breakdown.column, labels);
  return breakdown.bucket === null ? name : `${name} ${t(`builder.by_bucket.${breakdown.bucket}`)}`;
}

interface Output {
  kind: 'break' | 'measure';
  index: number;
  as: string;
  words: string;
}

/** The result's columns of a summary, in the result's order, each with the words its pill says. */
export function outputs(def: BuilderDef | null, labels: LabelIndex): Output[] {
  if (def === null) return [];
  const words = (text: string) => text.slice(0, LABEL_LIMIT);
  return [
    ...def.breakdowns.map((b, index): Output => ({ kind: 'break', index, as: b.as, words: words(breakdownWords(b, labels)) })),
    ...def.measures.map((m, index): Output => ({ kind: 'measure', index, as: m.as, words: words(measureWords(m, labels)) })),
  ];
}

/** "مجموع المبلغ حسب المدينة"; a question with no summary is named by nothing here. */
export function suggestedName(def: BuilderDef, labels: LabelIndex): string {
  const what = def.measures.map((m) => measureWords(m, labels)).join(t('desk.name_and'));
  const by = def.breakdowns.map((b) =>
    b.bucket === null ? t('desk.name_by').replace('{column}', columnWords(b.column, labels)) : t(`builder.by_bucket.${b.bucket}`),
  );
  if (what === '') return '';
  return [what, ...by].join(' ');
}

/** The entry an output had before the change: under its own name, or under the one it was renamed from. */
function earlier(output: Output, was: readonly Output[], now: readonly Output[]): Output | undefined {
  return was.find((o) => o.as === output.as) ?? was.find((o) => o.kind === output.kind && o.index === output.index && !now.some((n) => n.as === o.as));
}

function entryFor(output: Output, old: Output | undefined, entry: TableColumn | undefined): TableColumn {
  if (old === undefined) return { ...entry, name: output.as, hidden: entry?.hidden ?? false, label: entry?.label ?? output.words };
  const next: TableColumn = { ...entry, name: output.as, hidden: entry?.hidden ?? false };
  // Ours to keep in step; any other label is a person's, and stays.
  if (entry?.label === old.words) next.label = output.words;
  return next;
}

/**
 * The column labels after a change in the builder: a new output takes its pill's words, a changed one follows while
 * its label is still those words, a removed one drops its entry. Outputs keep the result's order unless a person
 * arranged them.
 */
export function relabel(visual: VisualConfig, before: BuilderDef | null, next: BuilderDef, labels: LabelIndex): VisualConfig {
  const was = outputs(before, labels);
  const now = outputs(next, labels);
  if (JSON.stringify(was) === JSON.stringify(now)) return visual;
  const saved = visual.table_columns ?? [];
  const old = now.map((output) => earlier(output, was, now));
  const written = now.map((output, at) => entryFor(output, old[at], saved.find((c) => c.name === (old[at]?.as ?? output.as))));
  const gone = new Set([...was.map((o) => o.as), ...now.map((o) => o.as)]);
  const others = saved.filter((c) => !gone.has(c.name));
  const oldOrder = saved.map((c) => c.name).filter((name) => was.some((o) => o.as === name));
  const arranged = oldOrder.join('\n') !== was.map((o) => o.as).filter((name) => oldOrder.includes(name)).join('\n');
  // A person's order stays, and what is new goes after it.
  const at = (column: TableColumn) => {
    const index = saved.findIndex((c) => c.name === column.name);
    return index < 0 ? saved.length : index;
  };
  const ordered = arranged ? [...written].sort((a, b) => at(a) - at(b)) : written;
  const columns = [...ordered, ...others];
  if (columns.length === 0) {
    const bare = { ...visual };
    delete bare.table_columns;
    return bare;
  }
  return { ...visual, table_columns: columns };
}
