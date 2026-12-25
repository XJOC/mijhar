import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

import type { BuilderDef, ColumnRef } from '../../api/builder';
import type { DashboardFilter, FilterValues, Layout, Schema } from '../../api/types';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { BuilderEnvProvider, type BuilderEnv } from './BuilderContext';
import type { Zone } from './columnActions';
import { ColumnMenu } from './ColumnMenu';
import { hasTable } from './defOps';
import { DeskFrame } from './DeskFrame';
import { DeskMore, StageLine, type MoreEntry } from './DeskMore';
import { DeskSide, useDisplaySettings, type DisplaySettings } from './DeskSide';
import type { LabelIndex } from './labels';
import type { Missing } from './missing';
import { PanelRouter, type OpenState } from './Panels';
import { pillKeyOf, type OpenPanel } from './panelState';
import { QuestionSteps } from './QuestionSteps';
import { StepsLoading } from './Step';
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
function Start({ props, ready }: { props: DeskLayoutProps; ready: boolean }) {
  return (
    <div className={`desk overflow-auto max-phone:overflow-visible ${props.shape === 'seamed' ? 'on-sheet bg-panel' : ''}`}>
      {ready ? (
        <TableStart onSql={props.onSql} head={props.head} database={props.database} />
      ) : (
        <div className="px-6 py-4 max-phone:px-4">
          <div className="flex flex-wrap items-center justify-end gap-3">{props.database}{props.head}</div>
          <QueryView query={props.schema} loading={<Skeleton lines={8} />}>{() => null}</QueryView>
        </div>
      )}
    </div>
  );
}

/** The steps, and what stands in their place while the tables are read or when they could not be. */
function Side({ props, ready, panel }: { props: DeskLayoutProps; ready: boolean; panel: ReturnType<typeof useOpenPanel> }) {
  const { schema, missing } = props;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto max-phone:overflow-visible">
      {ready ? (
        <>
          <StageLine />
          <QuestionSteps openKey={panel.openKey} onOpen={panel.onOpen} missing={missing} />
        </>
      ) : (
        <div className={schema.isError ? 'px-5 py-4 max-sheet:px-4' : ''}><QueryView query={schema} loading={<StepsLoading />}>{() => null}</QueryView></div>
      )}
    </div>
  );
}

/** The start page is gone with the button that was pressed, so focus goes on to the first step it opened. */
function useFocusSteps(chosen: boolean, root: RefObject<HTMLDivElement | null>) {
  const was = useRef(chosen);
  useEffect(() => {
    if (chosen && !was.current && document.activeElement === document.body) {
      root.current?.querySelector<HTMLElement>('[data-zone="measure"] [data-add]')?.focus();
    }
    was.current = chosen;
  }, [chosen, root]);
}

interface OpenColumn {
  column: ColumnRef;
  anchor: HTMLElement;
  onLabels: () => void;
}

/**
 * The desk (DESIGN.md, Question builder): the question's name, under it its steps in one column, and beside them its
 * answer. The open editor, its suggestions and the environment sit above them all.
 */
export default function DeskLayout(props: DeskLayoutProps) {
  const { def, shape, missing, onDef } = props;
  const root = useRef<HTMLDivElement>(null);
  const panel = useOpenPanel(def, root);
  const [column, setColumn] = useState<OpenColumn | null>(null);
  const suggestions = useValueSuggestions(props.projectId, props.admin);
  const settings = useDisplaySettings(props.display, root);
  useFocusSteps(hasTable(def), root);
  const builder = builderOf(props);
  const ready = builder !== null;
  const more = ready ? <DeskMore entries={props.entries} blocked={missing.length > 0 && !def.source} /> : null;
  // A second press on the head whose menu is open closes it.
  const onColumn: DeskControls['onColumn'] = (ref, anchor, onLabels) => setColumn((current) => (current?.anchor === anchor ? null : { column: ref, anchor, onLabels }));
  return (
    <BuilderEnvProvider value={builder}>
      {!hasTable(def) ? <Start props={props} ready={ready} /> : (
        <DeskFrame ref={root} shape={shape} onBoard={props.onBoard} head={props.head} side={
          <DeskSide settings={settings} database={props.database} display={props.display} back={t('desk.back_steps')}>
            <Side props={props} ready={ready} panel={panel} />
          </DeskSide>
        }>
          {props.drawer}
          {props.answer({ settings, more, onColumn: ready ? onColumn : undefined })}
        </DeskFrame>
      )}
      {settings.panel}
      {ready && panel.open !== null && <PanelRouter open={panel.open} setOpen={panel.setOpen} onDef={onDef} suggestions={suggestions} />}
      {ready && column !== null && <ColumnMenu {...column} onStep={panel.goTo} onOpen={panel.onOpen} onClose={() => setColumn(null)} />}
    </BuilderEnvProvider>
  );
}
