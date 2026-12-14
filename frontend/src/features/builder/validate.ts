import type { BuilderDef } from '../../api/builder';
import type { BuilderIssue, IssueRule, Report } from './issues';
import { checkCondition } from './validateCondition';
import { checkReferences } from './validateRefs';
import { LIMITS, exprRule } from './validateText';

export type { BuilderIssue, IssueRule } from './issues';

const BUCKETS = ['day', 'week', 'month', 'quarter', 'year'];
const COMPUTED_TYPES = ['number', 'text', 'date'];

function checkCounts(def: BuilderDef, report: Report): void {
  const counts: [string, number, number][] = [
    ['joins', def.joins.length, LIMITS.joins],
    ['computed', def.computed.length, LIMITS.computed],
    ['conditions', def.conditions.length, LIMITS.conditions],
    ['measures', def.measures.length, LIMITS.measures],
    ['breakdowns', def.breakdowns.length, LIMITS.breakdowns],
    ['columns', def.columns.length, LIMITS.columns],
    ['sort', def.sort.length, LIMITS.sort],
  ];
  for (const [path, length, max] of counts) {
    report(path, length > max ? 'too_many' : null);
  }
}

function checkOwnFields(def: BuilderDef, report: Report): void {
  def.computed.forEach((computed, index) => {
    const at = `computed[${String(index)}]`;
    report(`${at}.expr`, exprRule(computed.expr));
    report(`${at}.type`, COMPUTED_TYPES.includes(computed.type) ? null : 'bad_enum');
  });
  def.breakdowns.forEach((breakdown, index) => {
    const ok = breakdown.bucket === null || BUCKETS.includes(breakdown.bucket);
    report(`breakdowns[${String(index)}].bucket`, ok ? null : 'bad_enum');
  });
  def.conditions.forEach((condition, index) => checkCondition(condition, `conditions[${String(index)}]`, report));
  const limit = def.limit;
  const limitOk = limit === null || (Number.isInteger(limit) && limit >= 1 && limit <= LIMITS.maxLimit);
  report('limit', limitOk ? null : 'bad_value');
}

function checkExtensions(def: BuilderDef, report: Report) {
  if (def.source) {
    let depth = 0;
    for (let inner = def.source; inner.source && depth < 4; inner = inner.source) depth++;
    if (depth >= 4) report('source', 'too_many');
    else validateBuilderDef(def.source).forEach(({ path, rule }) => report(`source.${path}`, rule));
  }
  if (def.any_of !== undefined) {
    const fixed = def.conditions.filter((c) => !c.op.startsWith('filter')).length;
    if (!Number.isInteger(def.any_of) || def.any_of < 2 || def.any_of > fixed) report('any_of', 'bad_count');
  }
  const width = def.bin_width;
  if (width !== undefined && (!Number.isInteger(width) || width < 1 || width > 1e9 || def.breakdowns.length !== 1 || def.breakdowns[0]?.bucket !== null)) {
    report('bin_width', 'bad_value');
  }
  if (def.running && (def.breakdowns.length !== 1 || !def.measures.some((m) => m.fn === 'count' || m.fn === 'sum'))) {
    report('running', 'not_allowed');
  }
}

/**
 * The rules the server applies to a saved definition, so a refused one is never sent. What it cannot
 * check is the schema and the dashboard's filters, which change after saving.
 */
export function validateBuilderDef(def: BuilderDef): BuilderIssue[] {
  const issues: BuilderIssue[] = [];
  const report: Report = (path: string, rule: IssueRule | null) => {
    if (rule !== null) {
      issues.push({ path, rule });
    }
  };
  report('version', def.version === 1 ? null : 'version');
  checkExtensions(def, report);
  checkCounts(def, report);
  checkReferences(def, report);
  checkOwnFields(def, report);
  const bytes = new TextEncoder().encode(JSON.stringify(def)).length;
  report('', bytes > LIMITS.definitionBytes ? 'too_large' : null);
  return issues;
}
