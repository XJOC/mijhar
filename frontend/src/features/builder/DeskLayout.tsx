import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

import type { BuilderDef } from '../../api/builder';
import type { DashboardFilter, FilterValues, Layout, Schema } from '../../api/types';
import { Icon } from '../../components/icons';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { LINE_ACTION } from '../dashboards/cardTools';
import { BuilderEnvProvider, type BuilderEnv } from './BuilderContext';
import { ColumnShelf } from './ColumnShelf';
import { hasSummary, hasTable } from './defOps';
import { DeskFrame } from './DeskFrame';
import { DeskMore, StageLine, type MoreEntry } from './DeskMore';
import { DeskSide, useDisplaySettings, type DisplaySettings } from './DeskSide';
import type { LabelIndex } from './labels';
import type { Missing } from './missing';
import { PanelRouter, type OpenState } from './Panels';
import { pillKeyOf, type OpenPanel } from './panelState';
import { QuestionRows } from './QuestionPanel';
import { StepsLoading } from './StepSection';
import { TableStart } from './TableStart';
import { useValueSuggestions } from './useValueSuggestions';

export interface DeskControls {
  /** The display settings, which take the columns' place beside the question; a phone gives them a sheet. */
  settings: Pick<DisplaySettings, 'open' | 'toggle'>;
  /** Opens the list of the columns plain rows show; undefined for a question that calculates. */
  columns: ((anchor: HTMLElement) => void) | undefined;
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
  /** The panel "المزيد" opened, between the rows and the answer. */
  drawer?: ReactNode;
  entries: readonly (readonly MoreEntry[])[];
  /** The answer under its one line of tools. */
  answer: (desk: DeskControls) => ReactNode;
  folded: boolean;
  onFold: () => void;
  /** Absent for whoever writes no SQL. */
  onSql: (() => void) | undefined;
}

/** What every part of the desk reads, once the tables are here. */
function builderOf(props: DeskLayoutProps): BuilderEnv | null {
  const { def, schema, labels, filters, projectId, admin, limited = false, values, onDef } = props;
  return schema.data === undefined ? null : { def, schema: schema.data, labels, filters, projectId, admin, limited, values, onDef };
}

function useOpenPanel(def: BuilderDef) {
  const [open, setOpen] = useState<OpenState | null>(null);
  // A choice removed in its own editor takes its pill along, so focus goes on to the row it stood in.
  const row = useRef<Element | null>(null);
  useEffect(() => {
    if (document.activeElement === document.body) row.current?.querySelector<HTMLElement>('[data-add], button')?.focus();
    row.current = null;
  }, [def]);
  const onOpen: OpenPanel = (state, anchor) => {
    row.current = anchor.closest('[data-zone]');
    // A second press on the pill whose editor is open closes it.
    setOpen((current) => (current !== null && pillKeyOf(current.state) !== null && pillKeyOf(current.state) === pillKeyOf(state) ? null : { state, anchor }));
  };
  return { open, setOpen, onOpen, openKey: pillKeyOf(open?.state ?? null) };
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

/** The four rows, and what stands in their place while the tables are read. */
function Rows({ props, ready, panel }: { props: DeskLayoutProps; ready: boolean; panel: ReturnType<typeof useOpenPanel> }) {
  const { schema, missing, folded, onFold } = props;
  if (!ready) return <div className={schema.isError ? 'px-6 py-4 max-phone:px-4' : ''}><QueryView query={schema} loading={<StepsLoading />}>{() => null}</QueryView></div>;
  if (folded) {
    return (
      <div className="border-b border-seam px-3.25 py-1.5 max-phone:px-1.25">
        <button type="button" onClick={onFold} className={LINE_ACTION}><Icon name="chevronDown" />{t('builder.expand')}</button>
      </div>
    );
  }
  return (
    <>
      <StageLine />
      <QuestionRows openKey={panel.openKey} onOpen={panel.onOpen} missing={missing} />
    </>
  );
}

/** The start page is gone with the button that was pressed, so focus goes on to the columns of the chosen table. */
function useFocusShelf(chosen: boolean, root: RefObject<HTMLDivElement | null>) {
  const was = useRef(chosen);
  useEffect(() => {
    if (chosen && !was.current && document.activeElement === document.body) {
      // The shelf's search, or on a phone's strip its first column: a search field there would raise the keyboard.
      const shelf = root.current?.querySelector('aside');
      (shelf?.querySelector<HTMLElement>('input') ?? shelf?.querySelector<HTMLElement>('[data-column]') ?? shelf?.querySelector<HTMLElement>('button'))?.focus();
    }
    was.current = chosen;
  }, [chosen, root]);
}

/**
 * The desk (DESIGN.md, Question builder): the columns at inline-start, and beside them the question's name, its four
 * rows and its answer. The open editor, its suggestions and the environment sit above them all.
 */
export default function DeskLayout(props: DeskLayoutProps) {
  const { def, shape, missing, onDef, folded, onFold } = props;
  const panel = useOpenPanel(def);
  const suggestions = useValueSuggestions(props.projectId, props.admin);
  const root = useRef<HTMLDivElement>(null);
  const settings = useDisplaySettings(props.display, root);
  useFocusShelf(hasTable(def), root);
  const builder = builderOf(props);
  const ready = builder !== null;
  const more = ready ? <DeskMore entries={props.entries} blocked={missing.length > 0 && !def.source} folded={folded} onFold={onFold} /> : null;
  const columns = ready && !hasSummary(def) ? (anchor: HTMLElement) => panel.onOpen({ kind: 'columns' }, anchor) : undefined;
  // Tables that could not be read say so once, over the rows, so the column beside them stays empty.
  const waiting = props.schema.isError ? null : <div className="p-4"><Skeleton lines={6} /></div>;
  return (
    <BuilderEnvProvider value={builder}>
      {!hasTable(def) ? <Start props={props} ready={ready} /> : (
        <DeskFrame ref={root} shape={shape} head={props.head} side={
          <DeskSide settings={settings} database={props.database} display={props.display} back={t('desk.back_columns')}>
            {ready ? <ColumnShelf onOpen={panel.onOpen} missing={missing} /> : waiting}
          </DeskSide>
        }>
          <Rows props={props} ready={ready} panel={panel} />
          {props.drawer}
          {props.answer({ settings, columns, more })}
        </DeskFrame>
      )}
      {settings.panel}
      {ready && panel.open !== null && <PanelRouter open={panel.open} setOpen={panel.setOpen} onDef={onDef} suggestions={suggestions} />}
    </BuilderEnvProvider>
  );
}
