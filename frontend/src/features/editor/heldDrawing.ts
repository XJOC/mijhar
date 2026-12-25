import type { BuilderDef, BuilderMeasure } from '../../api/builder';
import type { VisualConfig } from '../../api/types';
import { hasSummary } from '../builder/defOps';
import { sameRef } from '../builder/refs';
import { usesBuilderSummary } from './previewInput';
import { MAX_SERIES } from './typeConfig';
import type { WidgetForm } from './widgetInput';

const PARTS = ['breakdowns', 'measures'] as const;
type Part = (typeof PARTS)[number];

/** What each column of the answer is called after a change; null for one that went. A renamed one keeps its place. */
function follow(before: BuilderDef, next: BuilderDef): ReadonlyMap<string, string | null> {
  return new Map(PARTS.flatMap((part) => {
    const now = next[part].map(({ as }) => as);
    const same = before[part].length === now.length;
    return before[part].map(({ as }, at): [string, string | null] => [as, now.includes(as) ? as : ((same ? now[at] : undefined) ?? null)]);
  }));
}

const counts = ({ fn }: BuilderMeasure) => fn === 'count' || fn === 'distinct';

/** Whether a calculation still gives the same kind of figure: a sum and an average of one column are both amounts of it, and a count is of nothing. */
function sameKind(was: BuilderMeasure, is: BuilderMeasure): boolean {
  return counts(was) || counts(is) ? counts(was) === counts(is) : 'column' in was && 'column' in is && sameRef(was.column, is.column);
}

/** Columns with a line need one of each. */
const hasBoth = ({ y, lines = [] }: VisualConfig) => lines.length > 0 && y.some((name) => !lines.includes(name));

/**
 * A drawing a person picked, over the question as it has become: the names it reads followed, and the values that went
 * dropped. Null when it would leave out something the question now calculates or splits by, or lost what it stands on;
 * the question then chooses its drawing again. `money` are the question's amounts: what is calculated anew takes its
 * unit from them, and the rest keeps what the person set.
 */
export function heldDrawing({ chart_type: type, visual_config: visual }: WidgetForm, before: BuilderDef, next: BuilderDef, money: readonly string[]): VisualConfig | null {
  // A summary with settings of its own says itself what it lacks.
  if (usesBuilderSummary(visual)) return visual;
  if (hasSummary(before) !== hasSummary(next)) return null;
  const now = follow(before, next);
  const called = (names: readonly string[]) => names.flatMap((name) => now.get(name) ?? (now.has(name) ? [] : [name]));
  const came = (part: Part) => next[part].map(({ as }) => as).filter((name) => ![...now.values()].includes(name));
  const values = came('measures');
  const anew = next.measures.filter((is) => !before.measures.some((was) => now.get(was.as) === is.as && sameKind(was, is))).map(({ as }) => as);
  const units = [...called(visual.money).filter((name) => !anew.includes(name)), ...anew.filter((name) => money.includes(name))];
  const held: VisualConfig = { ...visual, y: called(visual.y), money: units };
  // One whose column went stays as it is: the card says that its link needs another look.
  if (visual.board_link) held.board_link = { ...visual.board_link, column: called([visual.board_link.column])[0] ?? visual.board_link.column };
  // Rows show whatever comes.
  if (type === 'table') return held;
  const numbers = type === 'kpi' && visual.kpi_mode !== 'series';
  if (came('breakdowns').length > 0 || (values.length > 0 && !numbers && type !== 'combo')) return null;
  // A sum added to numbers is another number beside them, and to columns with a line another line.
  if (numbers || type === 'combo') held.y = [...held.y, ...(visual.y.length > 0 ? values : [])];
  if (type === 'combo') held.lines = [...called(visual.lines ?? []), ...values];
  // One value more than a combo names would fall under "others".
  if (hasBoth(visual) && (!hasBoth(held) || held.y.length > MAX_SERIES)) return null;
  if (visual.goal && 'column' in visual.goal) {
    const [column] = called([visual.goal.column]);
    if (column === undefined) return null;
    held.goal = { column };
  }
  for (const axis of ['x', 'col_col', 'target'] as const) {
    const name = visual[axis];
    if (typeof name !== 'string') continue;
    const [stays] = called([name]);
    if (stays === undefined) return null;
    held[axis] = stays;
  }
  return visual.y.length > 0 && held.y.length === 0 ? null : held;
}
