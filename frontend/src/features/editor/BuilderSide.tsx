import { lazy, Suspense, type ReactNode } from 'react';

import type { ChartType, QueryResult, Schema } from '../../api/types';
import { Button } from '../../components/Button';
import { ChartTypeIcon } from '../../components/ChartTypeIcon';
import { t, type MessageKey } from '../../i18n';
import type { DeskControls } from '../builder/DeskLayout';
import type { MoreEntry } from '../builder/DeskMore';
import type { VisualReason } from '../builder/suggestVisual';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { useSubjectText } from '../questions/words';
import { BuilderQueryPanel } from './BuilderQueryPanel';
import { CHART_TYPE_LABEL } from './chartTypes';
import { fittingTypes, rareType } from './rareAxes';
import { rowsOffered, SourceDrawer, type SourceExtra, type SourceTab } from './SourceTabs';
import { applySuggestion, type BuilderCard } from './useBuilderCard';
import type { CardDraft } from './useCardDraft';
import { withType, type WidgetForm } from './widgetInput';

// The builder is its own chunk: a SQL card never downloads it, a builder card or a new card on MySQL does.
const DeskLayout = lazy(() => import('../builder/DeskLayout'));

// The shapes each form of question reads well as, three at most so the tools keep to one line. Progress and gauge need a goal or a range, so they wait in "all".
const SHAPES_FOR: Record<VisualReason, readonly ChartType[]> = {
  date_breakdown: ['line', 'bar', 'table'],
  category_breakdown: ['bar', 'pie', 'table'],
  single_measure: ['kpi', 'table'],
  two_breakdowns: ['table', 'pivot', 'bar'],
  several_measures: ['table', 'kpi'],
  no_summary: ['table', 'bar'],
};

/**
 * Two or three shapes worth a button: what the question's form calls for, the rare ones only when the result fits
 * them, and always the one the card has now.
 */
export function deskShapes(reason: VisualReason, current: ChartType, result: QueryResult | null): ChartType[] {
  const fits: readonly ChartType[] = fittingTypes(result);
  const shapes = SHAPES_FOR[reason].filter((type) => !rareType(type) || fits.includes(type));
  if (shapes.includes(current)) return shapes;
  return [...shapes.slice(0, 2), current];
}

function ShapeButtons({ draft }: { draft: CardDraft }) {
  const { builder, form } = draft;
  const { suggestion } = builder;
  if (suggestion === null) return null;
  const result = draft.preview.lastGood?.result ?? null;
  const pick = (type: ChartType) =>
    builder.onUserForm(type === suggestion.type ? applySuggestion(form, suggestion, draft.isNew) : withType(form, type, draft.isNew, result));
  return (
    <div role="group" aria-label={t('desk.shapes')} className="flex flex-wrap items-center gap-0.5">
      {deskShapes(suggestion.reason, form.chart_type, result).map((type) => (
        <button key={type} type="button" aria-pressed={form.chart_type === type} onClick={() => pick(type)}
          className="inline-flex h-control items-center gap-1.75 rounded-sm px-2 text-control text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink aria-pressed:bg-accent-wash aria-pressed:font-medium aria-pressed:text-ink aria-pressed:shadow-[inset_0_0_0_1px_var(--color-accent)] max-phone:h-11">
          <ChartTypeIcon type={type} size={18} />
          {t(CHART_TYPE_LABEL[type])}
        </button>
      ))}
    </div>
  );
}

export interface BuilderDeskProps {
  draft: CardDraft;
  schema: Schema | undefined;
  runPrimary: boolean;
  tab: SourceTab;
  onTab: (tab: SourceTab) => void;
  extra?: SourceExtra | undefined;
  database: ReactNode;
  display: ReactNode;
  answer: ReactNode;
  /** The card is a question's, drawn alone on the stage. */
  alone: boolean;
}

/** The editor's own doors in "المزيد": the question's filters and the rows behind a mark. */
function useEntries({ draft, extra, onTab }: Pick<BuilderDeskProps, 'draft' | 'extra' | 'onTab'>): MoreEntry[] {
  const words = useSubjectText();
  const filters: MoreEntry[] = extra === undefined ? [] : [{ key: 'extra', label: extra.label, count: extra.count, onPick: () => onTab('extra') }];
  const rows: MoreEntry[] = rowsOffered(draft) ? [{ key: 'rows', label: words('editor.rows_tab'), onPick: () => onTab('rows') }] : [];
  return [...filters, ...rows];
}

/** The desk over the card's question, with the editor's parts in its slots. */
export function BuilderDesk(props: BuilderDeskProps) {
  const { draft, database, answer, runPrimary } = props;
  const { builder, form, preview } = draft;
  const shape = useBoardLayout();
  const entries = useEntries(props);
  const def = builder.def;
  if (def === null) return null;
  const tools = ({ showShapes, more }: DeskControls) => (
    <BuilderQueryPanel builder={builder} preview={preview} onRun={draft.run} runPrimary={runPrimary}
      shapes={<><ShapeButtons draft={draft} />{builder.suggestion !== null && <Button onClick={showShapes} className="border-transparent px-2">{t('desk.all_shapes')}</Button>}</>}
      more={more} />
  );
  // While the builder's chunk loads, what the editor already has stays on the screen.
  const loading = (
    <div>
      {database}
      <div role="status" aria-busy="true" aria-label={t('builder.loading_schema')} className="px-4 py-3 text-muted">{def.table === '' && t('builder.pick_table')}</div>
      {def.table !== '' && <>{tools({ showShapes: () => undefined, more: null })}{answer}</>}
    </div>
  );
  return (
    <Suspense fallback={loading}>
      <DeskLayout
        key={form.project_id}
        def={def}
        onDef={builder.setDef}
        projectId={form.project_id}
        filters={draft.filters}
        schema={builder.schema}
        labels={builder.labels}
        missing={builder.missing}
        admin={builder.admin}
        limited={builder.limited}
        values={builder.values}
        shape={shape}
        database={database}
        display={props.display}
        tools={tools}
        drawer={<SourceDrawer draft={draft} schema={props.schema} tab={props.tab} onTab={props.onTab} extra={props.extra} />}
        entries={entries}
        answer={answer}
        figure={props.alone && form.chart_type === 'kpi' && (preview.result?.rows.length ?? 0) > 0}
        folded={builder.folded}
        onFold={builder.toggleSteps}
        onSql={builder.limited ? undefined : builder.startSql}
        startTools={(builder.undo || builder.redo) && (
          <div className="flex gap-2 px-4 py-2">
            <Button disabled={!builder.undo} onClick={builder.undo}>{t('builder.preview_undo')}</Button>
            <Button disabled={!builder.redo} onClick={builder.redo}>{t('builder.preview_redo')}</Button>
          </div>
        )}
      />
    </Suspense>
  );
}

const WHY: Record<VisualReason, MessageKey> = {
  date_breakdown: 'builder.why.date_breakdown',
  category_breakdown: 'builder.why.category_breakdown',
  single_measure: 'builder.why.single_measure',
  two_breakdowns: 'builder.why.two_breakdowns',
  several_measures: 'builder.why.several_measures',
  no_summary: 'builder.why.no_summary',
};

/**
 * Under the type tiles. Until a type is picked the suggestion is applied and this says why; after that it only
 * offers the suggestion, and nothing changes on its own.
 */
export function SuggestionLine({ builder, form }: { builder: BuilderCard; form: WidgetForm }) {
  const { suggestion } = builder;
  if (suggestion === null) {
    return null;
  }
  const type = t(CHART_TYPE_LABEL[suggestion.type]);
  const why = t(WHY[suggestion.reason]);
  if (!builder.picked) {
    return <p className="text-label text-muted text-pretty">{t('builder.suggest_applied').replace('{type}', type).replace('{why}', why)}</p>;
  }
  if (suggestion.type === form.chart_type) {
    return null;
  }
  return (
    <div className="flex items-center justify-between gap-2 text-label text-muted">
      <span className="text-pretty">{t('builder.suggest_offer').replace('{type}', type).replace('{why}', why)}</span>
      <Button onClick={builder.applySuggested} className="border-transparent text-ink-2">
        {t('builder.suggest_use')}
      </Button>
    </div>
  );
}
