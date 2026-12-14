import { COMPARISONS } from '../../api/builder';
import type { BuilderDef, ColumnRef, ResultRef } from '../../api/builder';
import type { Report } from './issues';
import { isComputedRef, isResultRef } from './refs';
import { nameRule } from './validateText';

/** The tables a question holds: the base table, then each join in order. */
export function questionTables(def: BuilderDef): string[] {
  return [def.table, ...def.joins.map((join) => join.table)];
}

function checkColumnRef(def: BuilderDef, ref: ColumnRef, path: string, report: Report): void {
  if (isComputedRef(ref)) {
    report(path, def.computed.some((c) => c.name === ref.computed) ? null : 'unknown_ref');
    return;
  }
  report(`${path}.name`, nameRule(ref.name));
  report(path, questionTables(def).includes(ref.table) ? null : 'unknown_ref');
}

function checkJoins(def: BuilderDef, report: Report): void {
  const seen = [def.table];
  def.joins.forEach((join, index) => {
    const at = `joins[${String(index)}]`;
    report(`${at}.table`, nameRule(join.table) ?? (seen.includes(join.table) ? 'duplicate' : null));
    report(`${at}.kind`, join.kind === 'left' || join.kind === 'inner' || join.kind === 'right_outer' ? null : 'bad_enum');
    report(`${at}.from`, seen.includes(join.from) ? null : 'unknown_ref');
    report(`${at}.column`, nameRule(join.column));
    report(`${at}.ref_column`, nameRule(join.ref_column));
    const pairs = join.and ?? [];
    if (pairs.length > 9) report(`${at}.and`, 'too_many');
    const prior = [join, ...pairs];
    prior.forEach((pair, i) => {
      if (pair.comparison && !Object.hasOwn(COMPARISONS, pair.comparison)) {
        report(`${i ? `${at}.and[${String(i - 1)}]` : at}.comparison`, 'bad_enum');
      }
    });
    pairs.forEach((pair, i) => {
      const key = `${at}.and[${String(i)}]`;
      report(`${key}.column`, nameRule(pair.column));
      report(`${key}.ref_column`, nameRule(pair.ref_column));
      if (prior.slice(0, i + 1).some((p) => p.column === pair.column && p.ref_column === pair.ref_column && (p.comparison ?? 'eq') === (pair.comparison ?? 'eq'))) report(key, 'duplicate');
    });
    seen.push(join.table);
  });
}

function checkMeasures(def: BuilderDef, report: Report): void {
  def.measures.forEach((measure, index) => {
    const at = `measures[${String(index)}]`;
    if (measure.fn === 'count') {
      report(`${at}.column`, 'column' in measure ? 'not_allowed' : null);
      return;
    }
    if (!('column' in measure)) {
      report(`${at}.column`, 'missing');
      return;
    }
    checkColumnRef(def, measure.column, `${at}.column`, report);
  });
}

/** Result names are unique across the measures and the breakdowns together. */
function checkResultNames(def: BuilderDef, report: Report): void {
  const seen = new Set<string>();
  const visit = (name: string, path: string): void => {
    report(path, nameRule(name) ?? (seen.has(name) ? 'duplicate' : null));
    seen.add(name);
  };
  def.breakdowns.forEach((b, i) => visit(b.as, `breakdowns[${String(i)}].as`));
  def.measures.forEach((m, i) => visit(m.as, `measures[${String(i)}].as`));
}

function checkSort(def: BuilderDef, report: Report): void {
  const results = [...def.breakdowns.map((b) => b.as), ...def.measures.map((m) => m.as)];
  const summary = results.length > 0;
  def.sort.forEach((sort, index) => {
    const at = `sort[${String(index)}]`;
    report(`${at}.dir`, sort.dir === 'asc' || sort.dir === 'desc' ? null : 'bad_enum');
    const by: ColumnRef | ResultRef = sort.by;
    if (isResultRef(by)) {
      report(`${at}.by`, results.includes(by.result) ? null : 'unknown_ref');
      return;
    }
    // Under GROUP BY a plain column is not a valid ORDER BY key, so the browser keeps it out.
    report(`${at}.by`, summary ? 'not_allowed' : null);
    checkColumnRef(def, by, `${at}.by`, report);
  });
}

/** Everything that depends on other parts of the definition: tables, computed names, results. */
export function checkReferences(def: BuilderDef, report: Report): void {
  report('table', nameRule(def.table));
  checkJoins(def, report);
  const computedSeen = new Set<string>();
  def.computed.forEach((computed, index) => {
    const duplicate = computedSeen.has(computed.name);
    report(`computed[${String(index)}].name`, nameRule(computed.name) ?? (duplicate ? 'duplicate' : null));
    computedSeen.add(computed.name);
  });
  def.conditions.forEach((condition, index) => {
    checkColumnRef(def, condition.column, `conditions[${String(index)}].column`, report);
  });
  checkMeasures(def, report);
  def.breakdowns.forEach((breakdown, index) => {
    checkColumnRef(def, breakdown.column, `breakdowns[${String(index)}].column`, report);
  });
  checkResultNames(def, report);
  const hasSummary = def.measures.length + def.breakdowns.length > 0;
  report('columns', hasSummary && def.columns.length > 0 ? 'not_allowed' : null);
  def.columns.forEach((ref, index) => checkColumnRef(def, ref, `columns[${String(index)}]`, report));
  checkSort(def, report);
}
