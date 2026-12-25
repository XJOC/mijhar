import type { BuilderBreakdown, BuilderCondition, BuilderDef, BuilderMeasure, ColumnRef } from '../../api/builder';
import type { Schema, TableColumn, VisualConfig } from '../../api/types';
import { t } from '../../i18n';
import { presetOf } from './conditionModel';
import { isWritten } from './defaultNames';
import { hasSummary, hasTable } from './defOps';
import { joinDirection } from './joinDirection';
import { fnWord } from './fnWords';
import { columnWords, tableLabel, type LabelIndex } from './labels';
import { isComputedRef } from './refs';

// The server's caps on a column's label and on how many columns a table's settings name.
const LABEL_LIMIT = 80;
const COLUMN_LIMIT = 200;

/** What a question's words are made of: the admin's names, and the tables once they are read. */
export interface NameSource {
  labels: LabelIndex;
  schema: Schema | undefined;
}

/** The named thing a row of the question is, or null when a join may repeat it or nobody named it. */
function countedThing(def: BuilderDef, { labels, schema }: NameSource): string | null {
  const whole = schema !== undefined && def.joins.every((join) => (join.kind === 'left' || join.kind === 'inner') && joinDirection(join, schema) === 'many_to_one');
  return whole ? tableLabel(labels, def.table) : null;
}

/** "عدد الطلبات" where a row is one order, and "عدد الصفوف" anywhere else. */
export function countWords(def: BuilderDef, names: NameSource): string {
  const thing = countedThing(def, names);
  return thing === null ? fnWord('count') : t('builder.count_of').replace('{table}', thing);
}

/** "مجموع المبلغ", or what is counted. */
export function measureWords(measure: BuilderMeasure, def: BuilderDef, names: NameSource): string {
  return measure.fn === 'count' ? countWords(def, names) : `${fnWord(measure.fn)} ${columnWords(measure.column, names.labels)}`;
}

export function breakdownWords(breakdown: BuilderBreakdown, labels: LabelIndex): string {
  const name = columnWords(breakdown.column, labels);
  return breakdown.bucket === null ? name : `${name} ${t(`builder.by_bucket.${breakdown.bucket}`)}`;
}

interface Output {
  kind: 'row' | 'break' | 'measure';
  index: number;
  as: string;
  /** What the question says for it. */
  words: string;
  /** Somebody gave it a name of its own. */
  written: boolean;
}

/**
 * The columns of plain rows, in the result's order, when the admin named any of them. Two columns of one name reach
 * the result under the same key, so neither can be told apart by a label.
 */
function rowOutputs(def: BuilderDef, { labels, schema }: NameSource): Output[] {
  const table = schema?.tables.find((item) => item.name === def.table);
  const refs: ColumnRef[] = def.columns.length > 0 ? def.columns : (table?.columns ?? []).map(({ name }) => ({ table: def.table, name }));
  const found = refs.map((ref, index): Output => ({ kind: 'row', index, as: isComputedRef(ref) ? ref.computed : ref.name, words: columnWords(ref, labels).slice(0, LABEL_LIMIT), written: false }));
  const single = found.filter((output) => found.filter((other) => other.as === output.as).length === 1);
  return single.length > COLUMN_LIMIT || single.every((output) => output.words === output.as) ? [] : single;
}

/** The result's columns, in the result's order, each with the words the question says for it. */
export function outputs(def: BuilderDef | null, names: NameSource): Output[] {
  if (def === null || !hasTable(def)) return [];
  if (!hasSummary(def)) return rowOutputs(def, names);
  const words = (text: string) => text.slice(0, LABEL_LIMIT);
  return [
    ...def.breakdowns.map((b, index): Output => ({ kind: 'break', index, as: b.as, words: words(breakdownWords(b, names.labels)), written: isWritten(b) })),
    ...def.measures.map((m, index): Output => ({ kind: 'measure', index, as: m.as, words: words(measureWords(m, def, names)), written: isWritten(m) })),
  ];
}

const shown = ({ as, words, written }: Output) => (written ? as : words);

/** A later stage's columns are the results of the one before, so they go by the names those were given. */
export function stageLabels(def: BuilderDef | null, names: NameSource): LabelIndex {
  if (!def?.source) return names.labels;
  const before = { ...names, labels: stageLabels(def.source, names) };
  const columns = new Map(outputs(def.source, before).map((output) => [output.as, shown(output)]));
  return new Map([...before.labels, [def.table, { label: null, columns }]]);
}

/** What a condition adds to a name: up to two values it asks for, or its period. */
function conditionTail(condition: BuilderCondition): string[] {
  if (condition.op === 'is') return condition.values.length < 3 ? condition.values : [];
  const preset = condition.op === 'last' ? presetOf(condition) : null;
  return preset === null ? [] : [t(`builder.preset.${preset}`)];
}

function namedTable(def: BuilderDef, labels: LabelIndex): string {
  return def.source ? namedTable(def.source, labels) : (tableLabel(labels, def.table) ?? def.table);
}

/** "مجموع المبلغ حسب المدينة: مكتمل"; rows as they are take their table's name. */
export function suggestedName(def: BuilderDef, names: NameSource): string {
  if (!hasTable(def)) return '';
  const { labels } = names;
  const and = t('desk.name_and');
  const plain = def.breakdowns.filter((b) => b.bucket === null).map((b) => (isWritten(b) ? b.as : columnWords(b.column, labels))).join(and);
  const what = hasSummary(def) ? def.measures.map((m) => (isWritten(m) ? m.as : measureWords(m, def, names))).join(and) : namedTable(def, labels);
  const dates = def.breakdowns.flatMap((b) => (b.bucket === null ? [] : [what === '' ? breakdownWords(b, labels) : t(`builder.by_bucket.${b.bucket}`)]));
  const by = plain === '' || what === '' ? plain : t('desk.name_by').replace('{column}', plain);
  const tail = def.any_of ? [] : def.conditions.flatMap(conditionTail);
  const name = [what, by, ...dates].filter((part) => part !== '').join(' ');
  return tail.length === 0 ? name : `${name}: ${tail.join(`${t('list.comma')} `)}`;
}

/** The entry an output had before the change: under its own name, or under the one it was renamed from. */
function earlier(output: Output, was: readonly Output[], now: readonly Output[]): Output | undefined {
  const same = was.find((o) => o.as === output.as);
  // Another column in a row's place is another column, not a new name for the old one.
  return same ?? (output.kind === 'row' ? undefined : was.find((o) => o.kind === output.kind && o.index === output.index && !now.some((n) => n.as === o.as)));
}

function entryFor(output: Output, old: Output | undefined, entry: TableColumn | undefined): TableColumn {
  if (old === undefined) {
    // A column nobody named shows its own name without a label saying the same.
    const label = entry?.label ?? (shown(output) === output.as ? undefined : output.words);
    return { ...entry, name: output.as, hidden: entry?.hidden ?? false, ...(label === undefined ? {} : { label }) };
  }
  const next: TableColumn = { ...entry, name: output.as, hidden: entry?.hidden ?? false };
  // Ours to keep in step, and so is a name somebody took off; any other label is a person's, and stays.
  if (entry?.label === old.words || (old.written && !output.written && entry?.label === old.as)) next.label = output.words;
  if (output.written && output.as !== old.as) next.label = output.as;
  return next;
}

/** Whether a person set anything on a column beyond the words written for it here. */
function touched(entry: TableColumn, output: Output): boolean {
  return entry.hidden || entry.width !== undefined || entry.values !== undefined || (entry.label ?? output.as) !== output.words;
}

/**
 * The column labels after a change in the builder: a new output takes its pill's words, a changed one follows while
 * its label is still those words, a removed one drops its entry. Outputs keep the result's order unless a person
 * arranged them.
 */
export function relabel(visual: VisualConfig, before: BuilderDef | null, next: BuilderDef, names: NameSource): VisualConfig {
  const was = outputs(before, names);
  const now = outputs(next, names);
  if (JSON.stringify(was) === JSON.stringify(now)) return visual;
  const saved = visual.table_columns ?? [];
  const old = now.map((output) => earlier(output, was, now));
  const written = now.map((output, at) => entryFor(output, old[at], saved.find((c) => c.name === (old[at]?.as ?? output.as))));
  // What a person set on a plain column waits for it to come back.
  const kept = (o: Output) => o.kind === 'row' && saved.some((c) => c.name === o.as && touched(c, o));
  const gone = new Set([...was.filter((o) => !kept(o)).map((o) => o.as), ...now.map((o) => o.as)]);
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
