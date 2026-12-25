import { lazy, Suspense, type ReactNode } from 'react';

import type { Schema } from '../../api/types';
import { Button } from '../../components/Button';
import { t, type MessageKey } from '../../i18n';
import { DeskFrame } from '../builder/DeskFrame';
import type { DeskControls } from '../builder/DeskLayout';
import type { MoreEntry } from '../builder/DeskMore';
import { SIDE_DATABASE } from '../builder/DeskSide';
import { SearchLoading, StartFrame, StartLine, TablesLoading } from '../builder/StartFrame';
import { StepsLoading } from '../builder/Step';
import { StepsPage } from '../builder/StepsPage';
import { hasSummary } from '../builder/defOps';
import type { VisualReason } from '../builder/suggestVisual';
import { hasPeriod } from '../dashboards/AnalyticCard';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { useSubjectText } from '../questions/words';
import { useResultTools, type ResultEntry } from '../results/useResultTools';
import { CHART_TYPE_LABEL } from './chartTypes';
import { DeskAnswer } from './DeskAnswer';
import type { PreviewFrame } from './FramedCard';
import { rowsOffered, SourceDrawer, type SourceExtra, type SourceTab } from './SourceTabs';
import type { BuilderCard } from './useBuilderCard';
import type { CardDraft } from './useCardDraft';
import type { WidgetForm } from './widgetInput';

// The builder is its own chunk: a SQL card never downloads it, a builder card or a new card on MySQL does.
const DeskLayout = lazy(() => import('../builder/DeskLayout'));

export interface BuilderDeskProps {
  draft: CardDraft;
  /** The name and what is done to the whole question, or the start page's way back. */
  head: ReactNode;
  schema: Schema | undefined;
  runPrimary: boolean;
  tab: SourceTab;
  onTab: (tab: SourceTab) => void;
  extra?: SourceExtra | undefined;
  database: ReactNode;
  /** The display settings, and where in them the table's own are drawn; null while they are shut. */
  display: ReactNode;
  slot: HTMLElement | null;
  frame: PreviewFrame | null;
}

/**
 * The editor's own rows in "المزيد": the question's filters, the rows behind a mark and a run nothing asks for, then
 * the answer to take away.
 */
function useEntries({ draft, extra, onTab, runPrimary }: Pick<BuilderDeskProps, 'draft' | 'extra' | 'onTab' | 'runPrimary'>, results: ResultEntry[]): MoreEntry[][] {
  const words = useSubjectText();
  const filters: MoreEntry[] = extra === undefined ? [] : [{ key: 'extra', icon: 'eye', label: extra.label, count: extra.count, onPick: () => onTab('extra') }];
  const rows: MoreEntry[] = rowsOffered(draft) ? [{ key: 'rows', icon: 'table', label: words('editor.rows_tab'), onPick: () => onTab('rows') }] : [];
  // One that waits to be asked has its run over the answer.
  const rerun: MoreEntry[] = !runPrimary && draft.builder.runnable && draft.builder.verdict?.auto === true ? [{ key: 'run', icon: 'refresh', label: t('desk.rerun'), onPick: draft.run }] : [];
  return [[...filters, ...rows, ...rerun], results];
}

/** The menu a download began from, where the focus goes back when its receipt leaves. */
const moreButton = () => document.querySelector<HTMLElement>('[data-more] > * > button');

const NO_CONTROLS: DeskControls = { settings: { open: false, toggle: () => undefined }, onColumn: undefined, more: null };

/** The desk over the card's question, with the editor's parts in its slots. */
export function BuilderDesk(props: BuilderDeskProps) {
  const { draft, head, database, runPrimary, frame, slot } = props;
  const { builder, form } = draft;
  const shape = useBoardLayout();
  // Held here, over what a new run mounts again, so a download outlives the preview it was started from.
  const tools = useResultTools({ result: draft.preview.result, files: draft.preview.files, title: draft.name, visual: form.visual_config, origin: moreButton });
  // The answer to a comparison of periods is worked out from the rows, which are single days.
  const entries = useEntries(props, hasPeriod(form, draft.preview.result) ? [] : tools.entries);
  const def = builder.def;
  if (def === null) return null;
  const answer = (desk: DeskControls) => <DeskAnswer draft={draft} runPrimary={runPrimary} frame={frame} desk={desk} slot={slot} notice={tools.notice} />;
  // While the builder's chunk loads, what the editor already has stands where the desk will have it.
  const steps = draft.isNew && !hasSummary(def) ? <StepsPage shape={shape} head={head} database={database}><StepsLoading /></StepsPage> : null;
  const loading = def.table === '' ? (
    <StartFrame head={head}>
      <StartLine database={database}><SearchLoading /></StartLine>
      <TablesLoading />
    </StartFrame>
  ) : steps ?? (
    <DeskFrame shape={shape} onBoard={frame !== null} head={head} side={<aside aria-label={t('desk.side')}><div className={SIDE_DATABASE}>{database}</div><StepsLoading /></aside>}>
      {answer(NO_CONTROLS)}
    </DeskFrame>
  );
  return (
    <Suspense fallback={loading}>
      <DeskLayout
        def={def}
        onDef={builder.setDef}
        projectId={form.project_id}
        filters={draft.filters}
        schema={builder.schema}
        labels={builder.labels}
        kept={builder.kept}
        missing={builder.missing}
        admin={builder.admin}
        limited={builder.limited}
        values={builder.values}
        shape={shape}
        head={head}
        database={database}
        display={props.display}
        drawer={<SourceDrawer draft={draft} schema={props.schema} tab={props.tab} onTab={props.onTab} extra={props.extra} />}
        entries={entries}
        answer={answer}
        onBoard={frame !== null}
        isNew={draft.isNew}
        onShow={() => runPrimary && builder.runnable && draft.run()}
        onSql={builder.limited ? undefined : builder.startSql}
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
  several_by_date: 'builder.why.several_by_row',
  several_by_category: 'builder.why.several_by_row',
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
      <Button onClick={builder.applySuggested} className="shrink-0 border-transparent text-ink-2">
        {t('builder.suggest_use')}
      </Button>
    </div>
  );
}
