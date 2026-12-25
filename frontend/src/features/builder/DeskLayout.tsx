import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react';

import type { BuilderDef, ColumnRef } from '../../api/builder';
import type { DashboardFilter, FilterValues, Layout, Schema } from '../../api/types';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { RunFailure } from '../editor/RunFailure';
import { BuilderEnvProvider, type BuilderEnv } from './BuilderContext';
import type { Zone } from './columnActions';
import { ColumnMenu } from './ColumnMenu';
import { hasSummary, hasTable } from './defOps';
import { DeskFrame } from './DeskFrame';
import { DeskMore, StageLine, type MoreEntry } from './DeskMore';
import { DeskSide, SIDE_DATABASE, useDisplaySettings, type DisplaySettings } from './DeskSide';
import type { LabelIndex } from './labels';
import type { Missing } from './missing';
import { PanelRouter, type OpenState } from './Panels';
import { pillKeyOf, type OpenPanel } from './panelState';
import { QuestionSteps } from './QuestionSteps';
import { StepsLoading } from './Step';
import { StepsPage } from './StepsPage';
import { TableStart } from './TableStart';
import { useValueSuggestions } from './useValueSuggestions';

export interface DeskControls {
  /** The display settings, which take the steps' place beside the answer; a phone gives them a sheet. */
  settings: Pick<DisplaySettings, 'open' | 'toggle'>;
  /** What a column can do, asked at its head over the rows, with the way to its labels; absent until the tables are read. */
  onColumn: ((column: ColumnRef, anchor: HTMLElement, onLabels: () => void) => void) | undefined;
  /** "المزيد", once the tables are read. */
  more: ReactNode;
}

export interface DeskLayoutProps {
  def: BuilderDef;
  onDef: (def: BuilderDef) => void;
  projectId: number;
  filters: readonly DashboardFilter[];
  schema: UseQueryResult<Schema>;
  labels: LabelIndex;
  kept: readonly string[];
  missing: Missing[];
  admin: boolean;
  limited?: boolean;
  values?: FilterValues | undefined;
  /** The organisation's card shape. */
  shape: Layout;
  /** The name and what is done to the whole question; on the start page, the way back. */
  head: ReactNode;
  /** The database select; null when there is nothing to choose. */
  database: ReactNode;
  /** The display settings, behind "كل الأشكال والخيارات". */
  display: ReactNode;
  /** The panel "المزيد" opened, over the answer. */
  drawer?: ReactNode;
  entries: readonly (readonly MoreEntry[])[];
  /** The answer under its one line of tools. */
  answer: (desk: DeskControls) => ReactNode;
  /** The answer is a card, shown in its board's row. */
  onBoard: boolean;
  /** Not saved yet: it is asked on a page of its steps, and only then stands beside its answer. */
  isNew: boolean;
  /** The answer was asked for, which runs a question that does not run by itself. */
  onShow: () => void;
  /** Absent for whoever writes no SQL. */
  onSql: (() => void) | undefined;
}

/** What every part of the desk reads, once the tables are here. */
function builderOf(props: DeskLayoutProps): BuilderEnv | null {
  const { def, schema, labels, kept, filters, projectId, admin, limited = false, values, onDef } = props;
  return schema.data === undefined ? null : { def, schema: schema.data, labels, kept, filters, projectId, admin, limited, values, onDef };
}

function useOpenPanel(def: BuilderDef, root: RefObject<HTMLDivElement | null>) {
  const [open, setOpen] = useState<OpenState | null>(null);
  // What was pressed may leave with the change it made, so focus goes on to the step the change stands in.
  const step = useRef<Element | null>(null);
  useEffect(() => {
    if (document.activeElement === document.body) (step.current?.querySelector<HTMLElement>('[data-add]') ?? step.current?.querySelector('button'))?.focus();
    step.current = null;
  }, [def]);
  const onOpen: OpenPanel = (state, anchor) => {
    step.current = anchor.closest('[data-zone]') ?? step.current;
    // A second press on the pill whose editor is open closes it.
    setOpen((current) => (current !== null && pillKeyOf(current.state) !== null && pillKeyOf(current.state) === pillKeyOf(state) ? null : { state, anchor }));
  };
  const goTo = (zone: Zone) => {
    step.current = root.current?.querySelector(`[data-zone="${zone}"]`) ?? null;
  };
  return { open, setOpen, onOpen, goTo, openKey: pillKeyOf(open?.state ?? null) };
}

/** With no table chosen the desk gives way to the start page. */
function Start({ schema, shape, head, database, onSql }: DeskLayoutProps) {
  return (
    <div className={`desk overflow-auto max-phone:min-h-[calc(100dvh-52px)] max-phone:overflow-visible ${shape === 'seamed' ? 'on-sheet bg-panel' : ''}`}>
      <TableStart query={schema} head={head} database={database} onSql={onSql} />
    </div>
  );
}

/** The steps, and what stands in their place while the tables are read. */
function Side({ missing, ready, panel }: Pick<DeskLayoutProps, 'missing'> & { ready: boolean; panel: ReturnType<typeof useOpenPanel> }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto max-phone:overflow-visible">
      {ready ? (
        <>
          <StageLine />
          <QuestionSteps openKey={panel.openKey} onOpen={panel.onOpen} missing={missing} />
        </>
      ) : <StepsLoading />}
    </div>
  );
}

interface AskingProps extends Pick<DeskLayoutProps, 'missing' | 'shape' | 'head' | 'database' | 'drawer'> {
  /** The tables are read; until then skeletons stand for the steps. */
  ready: boolean;
  panel: ReturnType<typeof useOpenPanel>;
  onShow: () => void;
  ref: Ref<HTMLDivElement>;
}

/** A new question: its steps, large and one under another, and the one button that leads to the answer. */
function Asking({ missing, shape, head, database, drawer, ready, panel, onShow, ref }: AskingProps) {
  return (
    <StepsPage ref={ref} shape={shape} head={head}>
      {drawer}
      {ready ? (
        <>
          <QuestionSteps openKey={panel.openKey} onOpen={panel.onOpen} missing={missing} database={database} />
          <Button variant="primary" onClick={onShow} className="min-h-13 min-w-64 self-start text-title! font-bold! max-phone:w-full">{t('desk.show_answer')}</Button>
        </>
      ) : <StepsLoading database={database} />}
    </StepsPage>
  );
}

/** The button that asked for the answer leaves with its page, so focus goes on to the answer's first tool. */
function useAnswerFocus(asking: boolean, root: RefObject<HTMLDivElement | null>) {
  const was = useRef(asking);
  useEffect(() => {
    if (was.current === asking) return;
    was.current = asking;
    const answer = root.current?.querySelector<HTMLElement>('[data-answer]');
    // A phone has the steps over the answer, and it is the answer that was asked for.
    answer?.scrollIntoView({ block: 'start' });
    answer?.querySelector('button')?.focus({ preventScroll: true });
  }, [asking, root]);
}

interface UnreadProps extends Pick<DeskLayoutProps, 'schema' | 'shape' | 'head' | 'database'> {
  ref: Ref<HTMLDivElement>;
  /** It was tried again already, and failed again. */
  again: boolean;
  onRetry: () => void;
}

/** The tables could not be read, so there is neither a step nor an answer: the reason has the sheet, under the way to another database. */
function Unread({ schema, shape, head, database, again, onRetry, ref }: UnreadProps) {
  return (
    <DeskFrame ref={ref} shape={shape} onBoard={false} head={head} side={null}>
      <div className={`${SIDE_DATABASE} flex`}>{database}</div>
      <RunFailure error={schema.error} leads again={again} onRerun={onRetry} />
    </DeskFrame>
  );
}

/** What was pressed to come here is gone, the start page's row or a retry, so focus goes on to the first step, at what it offers. */
function useFocusSteps(arrived: boolean, root: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    if (arrived && document.activeElement === document.body) {
      root.current?.querySelector<HTMLElement>('[data-zone="measure"] :is([data-quick], [data-add])')?.focus();
    }
  }, [arrived, root]);
}

/** Another database starts the desk over, and its select with it, so focus goes back to the select that was changed. */
function useFocusDatabase(moved: boolean, { isPending, isError }: DeskLayoutProps['schema'], root: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    if (moved && document.activeElement === document.body) root.current?.querySelector<HTMLElement>('[data-database]')?.focus();
  }, [moved, isPending, isError, root]);
}

interface OpenColumn {
  column: ColumnRef;
  anchor: HTMLElement;
  onLabels: () => void;
}

interface DeskStage {
  /** The question came from the start page. */
  fromStart: boolean;
  /** Another database was chosen since. */
  moved: boolean;
  /** Its steps have the page, and the answer was not asked for yet. */
  asking: boolean;
  onAsked: () => void;
}

/** The question's name, under it its steps in one column, and beside them its answer. The open editor sits above them all. */
function Desk({ fromStart, moved, asking, onAsked, ...props }: DeskLayoutProps & DeskStage) {
  const { def, shape, missing, onDef } = props;
  const root = useRef<HTMLDivElement>(null);
  const panel = useOpenPanel(def, root);
  useAnswerFocus(asking, root);
  const [column, setColumn] = useState<OpenColumn | null>(null);
  const suggestions = useValueSuggestions(props.projectId, props.admin);
  const settings = useDisplaySettings(props.display, root);
  const [retried, setRetried] = useState(false);
  const ready = props.schema.data !== undefined;
  useFocusSteps(((fromStart && !moved) || retried) && ready, root);
  useFocusDatabase(moved, props.schema, root);
  const more = ready ? <DeskMore entries={props.entries} blocked={missing.length > 0 && !def.source} /> : null;
  // A second press on the head whose menu is open closes it.
  const onColumn: DeskControls['onColumn'] = (ref, anchor, onLabels) => setColumn((current) => (current?.anchor === anchor ? null : { column: ref, anchor, onLabels }));
  const retry = () => {
    setRetried(true);
    void props.schema.refetch();
  };
  if (!ready && props.schema.isError) return <Unread {...props} ref={root} again={retried} onRetry={retry} />;
  const show = () => {
    panel.setOpen(null);
    onAsked();
    props.onShow();
  };
  return (
    <>
      {asking ? <Asking {...props} ref={root} ready={ready} panel={panel} onShow={show} /> : <DeskFrame ref={root} shape={shape} onBoard={props.onBoard} head={props.head} side={
        <DeskSide settings={settings} database={props.database} display={props.display} back={t('desk.back_steps')}>
          <Side missing={missing} ready={ready} panel={panel} />
        </DeskSide>
      }>
        {props.drawer}
        {props.answer({ settings, more, onColumn: ready ? onColumn : undefined })}
      </DeskFrame>}
      {settings.panel}
      {ready && panel.open !== null && <PanelRouter open={panel.open} setOpen={panel.setOpen} onDef={onDef} suggestions={suggestions} />}
      {ready && column !== null && <ColumnMenu {...column} onStep={panel.goTo} onOpen={panel.onOpen} onClose={() => setColumn(null)} />}
    </>
  );
}

/**
 * The question builder (DESIGN.md, Question builder): the page a question starts on, then the desk it is worked on. A desk
 * is of one database: another starts it over, while the start page stays as it is around the select that changed it.
 */
export default function DeskLayout(props: DeskLayoutProps) {
  const chosen = hasTable(props.def);
  const [fromStart] = useState(!chosen);
  const [on, setOn] = useState({ database: props.projectId, moved: false });
  // On the start page the select stays where it is.
  if (on.database !== props.projectId) setOn({ database: props.projectId, moved: chosen });
  // Settled as the table is chosen, and held here so that another database does not ask for the answer by itself. One
  // that came with its calculation, from a ready question or a model, is asked already.
  const [asking, setAsking] = useState<boolean | null>(null);
  if (chosen === (asking === null)) setAsking(chosen ? props.isNew && !hasSummary(props.def) : null);
  return (
    <BuilderEnvProvider value={builderOf(props)}>
      {chosen ? <Desk key={props.projectId} fromStart={fromStart} moved={on.moved} asking={asking === true} onAsked={() => setAsking(false)} {...props} /> : <Start {...props} />}
    </BuilderEnvProvider>
  );
}
