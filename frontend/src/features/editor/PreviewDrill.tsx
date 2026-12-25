import { useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

import type { BuilderDef } from '../../api/builder';
import type { ChartType, QueryResult, Schema } from '../../api/types';
import { relabel, suggestedName, type NameSource } from '../builder/outputNames';
import { suggestVisual } from '../builder/suggestVisual';
import { isMonthColumn, writtenDate } from '../dashboards/charts/format';
import { CardContext, DrillContext, type CardInfo, type DrillApi, type PickRequest } from '../dashboards/drillContext';
import { drillQuestion } from './drillQuestion';
import { MarkRows } from './MarkRows';
import { toPreviewBody } from './previewInput';
import type { StandingAnswer } from './standingAnswer';
import { questionToPreview } from './useBuilderCard';
import type { CardDraft } from './useCardDraft';
import { usePreview } from './usePreview';

/**
 * What the drawing under a pressed mark is told. It stays the same object from one render to the next: a chart is
 * drawn anew for a new one, and an editor renders at every key.
 */
function useMarkContext(drills: boolean, title: string, inspect: (request: PickRequest) => void) {
  const outerDrill = useContext(DrillContext);
  const outerCard = useContext(CardContext);
  const latest = useRef(inspect);
  useLayoutEffect(() => { latest.current = inspect; });
  const pick = useCallback((request: PickRequest) => latest.current(request), []);
  const drill = useMemo<DrillApi>(() => (drills ? { filters: [], applied: {}, pick } : outerDrill), [drills, pick, outerDrill]);
  const card = useMemo<CardInfo>(() => (drills ? { id: 0, title, rows: true, off: false } : outerCard), [drills, title, outerCard]);
  return { drill, card };
}

const DRILLS: readonly ChartType[] = ['line', 'bar', 'area', 'pie', 'hbar'];

/** Whether a mark's value says which rows it was made of: the answer is split once, by a column a condition can name. */
function canDrill(def: BuilderDef | null, schema: Schema | undefined, result: QueryResult | null, type: ChartType): boolean {
  const split = def?.breakdowns.length === 1 ? def.breakdowns[0] : undefined;
  if (!def || !split || !schema || !result || !DRILLS.includes(type)) return false;
  const at = result.columns.indexOf(split.as);
  const value = result.rows.find((row) => row[at] != null)?.[at];
  return value != null && drillQuestion(def, schema, split.as, String(value)) !== null;
}

interface Picked {
  /** The question of the rows alone. */
  detail: BuilderDef;
  request: PickRequest;
  /** The drawing it was picked on: over another one the rows are gone. */
  from: QueryResult | null;
  type: ChartType;
}

/** "الطلبات: سبتمبر 2026", and how the rows are written: as the question's own rows are. */
function rowsLook({ detail, request, from }: Picked, names: NameSource & { schema: Schema }) {
  const { column, value } = request.target;
  const at = from?.columns.indexOf(column) ?? -1;
  const month = isMonthColumn(from?.rows.map((row) => row[at] ?? null) ?? []);
  const bare = { x: null, y: [], money: suggestVisual(detail, names.schema).money };
  return {
    title: `${suggestedName({ ...detail, conditions: [] }, names)}: ${writtenDate(value, month) ?? value}`,
    visual: relabel(bare, null, detail, names),
  };
}

interface PreviewDrillProps {
  draft: CardDraft;
  answer: StandingAnswer;
  /** Draws the answer, or in its place the rows behind a mark pressed on it, with the drawing kept mounted under them. */
  children: (rows: ReactNode | null) => ReactNode;
}

/** The preview, whose marks open the rows they were made of. */
export function PreviewDrill({ draft: { builder, filters, values }, answer: { form, preview: shown }, children }: PreviewDrillProps) {
  // The rows are those of the question the marks were drawn from, also while another is on its way.
  const def = builder.active ? form.builder : null;
  const { labels, schema: { data: schema } } = builder;
  const preview = usePreview();
  const [picked, setPicked] = useState<Picked | null>(null);
  const open = picked !== null && picked.from === shown.result && picked.type === form.chart_type ? picked : null;
  const run = (detail: BuilderDef) => preview.run(form.project_id, toPreviewBody(questionToPreview(detail), filters, values));
  const { drill, card } = useMarkContext(canDrill(def, schema, shown.result, form.chart_type), form.title, (request) => {
    const detail = def && schema ? drillQuestion(def, schema, request.target.column, request.target.value) : null;
    if (detail === null) return;
    setPicked({ detail, request, from: shown.result, type: form.chart_type });
    run(detail);
  });
  const back = () => {
    // The drawing is on show again before the focus goes back to its mark.
    flushSync(() => setPicked(null));
    preview.reset();
    open?.request.returnTo?.focus();
  };
  const rows = open === null || schema === undefined ? null : (
    <MarkRows {...rowsLook(open, { labels, schema })} preview={preview} onBack={back} onRun={() => run(open.detail)} />
  );
  // Always both providers, so a preview that gains or loses its result is not mounted again.
  return <DrillContext value={drill}><CardContext value={card}>{children(rows)}</CardContext></DrillContext>;
}
