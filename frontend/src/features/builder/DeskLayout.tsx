import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';

import type { BuilderDef } from '../../api/builder';
import type { DashboardFilter, FilterValues, Layout, Schema } from '../../api/types';
import { Icon } from '../../components/icons';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { useIsPhone } from '../../components/useIsPhone';
import { t } from '../../i18n';
import { LINE_ACTION } from '../dashboards/cardTools';
import { BuilderEnvProvider, type BuilderEnv } from './BuilderContext';
import { ColumnShelf } from './ColumnShelf';
import { hasSummary, hasTable } from './defOps';
import { DeskMore, StageLine, type MoreEntry } from './DeskMore';
import type { LabelIndex } from './labels';
import type { Missing } from './missing';
import { Panel, PanelBody } from './Panel';
import { PanelRouter, type OpenState } from './Panels';
import { pillKeyOf, type OpenPanel } from './panelState';
import { QuestionRows } from './QuestionPanel';
import { HEAD_ACTION, SIDE_HEAD } from './shelfAction';
import { StepsLoading } from './StepSection';
import { TableStart } from './TableStart';
import { useValueSuggestions } from './useValueSuggestions';

export interface DeskControls {
  /** The display settings, which take the columns' place beside the question; a phone gives them a sheet. */
  settings: { open: boolean; toggle: () => void };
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

// Joined, the question and its answer are one sheet beside the columns, which stay on the frame's ground. Spaced,
// everything stands on that ground and the answer alone is a card. A phone has one column, so its sheet holds all.
const SHAPES: Record<Layout, { frame: string; head: string; body: string }> = {
  seamed: { frame: 'max-phone:on-sheet max-phone:bg-panel', head: 'on-sheet bg-panel phone:rounded-ss-sheet', body: 'on-sheet bg-panel' },
  spaced: { frame: '', head: '', body: '' },
};

type Settings = ReturnType<typeof useDisplaySettings>;

/** The columns beside the question, or the display settings in their place. A phone has its own rows for the columns. */
function Side({ settings, columns, display, database }: { settings: Settings; columns: ReactNode; display: ReactNode; database: ReactNode }) {
  const id = useId();
  return (
    <aside aria-label={t('desk.side')} className="col-start-1 row-span-2 row-start-1 flex min-h-0 min-w-0 flex-col">
      {database}
      {/* Kept while the settings are open, so a search and its place in the list are there on the way back. */}
      <div hidden={settings.beside} className="flex min-h-0 flex-1 flex-col [&[hidden]]:hidden">{columns}</div>
      {settings.beside && (
        <section aria-labelledby={id} className="flex min-h-0 flex-1 flex-col">
          <div className={SIDE_HEAD}>
            <Icon name="settings" />
            <h3 id={id} className="min-w-0 flex-1 text-title font-bold">{t('desk.options')}</h3>
            <button type="button" data-back title={t('desk.back_columns')} onClick={settings.toggle} className={HEAD_ACTION}>{t('builder.done')}</button>
          </div>
          <div className="min-h-0 overflow-auto">{display}</div>
        </section>
      )}
    </aside>
  );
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

/** "كل الأشكال والخيارات": beside the question in the columns' place, and on a phone a sheet over it. */
function useDisplaySettings(display: ReactNode, root: RefObject<HTMLDivElement | null>) {
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<HTMLElement | null>(null);
  const phone = useIsPhone();
  const beside = open && !phone;
  const was = useRef(open);
  useEffect(() => {
    if (was.current === open) return;
    was.current = open;
    // The side changed under the reader, so focus goes to where it now begins, and back to what opened it.
    root.current?.querySelector<HTMLElement>(open ? '[data-back]' : '[data-settings]')?.focus();
  }, [open, root]);
  const toggle = () => {
    if (phone) setSheet(document.activeElement instanceof HTMLElement ? document.activeElement : null);
    else setOpen(!open);
  };
  const panel = phone && sheet !== null && (
    <Panel title={t('desk.options')} anchor={sheet} onClose={() => setSheet(null)}>
      <PanelBody>{display}</PanelBody>
    </Panel>
  );
  return { open: phone ? sheet !== null : open, beside, toggle, panel };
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

const GRID =
  'grid h-full min-h-0 grid-cols-[304px_minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] max-sheet:grid-cols-[272px_minmax(0,1fr)] max-phone:flex max-phone:h-auto max-phone:min-h-[calc(100dvh-52px)] max-phone:flex-col';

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
  const style = SHAPES[shape];
  const more = ready ? <DeskMore entries={props.entries} blocked={missing.length > 0 && !def.source} folded={folded} onFold={onFold} /> : null;
  const columns = ready && !hasSummary(def) ? (anchor: HTMLElement) => panel.onOpen({ kind: 'columns' }, anchor) : undefined;
  // Tables that could not be read say so once, over the rows, so the column beside them stays empty.
  const waiting = props.schema.isError ? null : <div className="p-4"><Skeleton lines={6} /></div>;
  return (
    <BuilderEnvProvider value={builder}>
      {!hasTable(def) ? <Start props={props} ready={ready} /> : (
        <div ref={root} data-shape={shape} className={`desk min-w-0 ${style.frame}`}>
          <div className={GRID}>
            <div className={`col-start-2 row-start-1 ${style.head}`}>{props.head}</div>
            <Side settings={settings} database={props.database} display={props.display}
              columns={ready ? <ColumnShelf onOpen={panel.onOpen} missing={missing} /> : waiting} />
            {/* The rows fold into one column by their own width, not the window's. */}
            <div className={`@container col-start-2 row-start-2 flex min-h-0 min-w-0 flex-col overflow-auto max-phone:flex-1 max-phone:overflow-visible ${style.body}`}>
              <Rows props={props} ready={ready} panel={panel} />
              {props.drawer}
              {props.answer({ settings, columns, more })}
            </div>
          </div>
        </div>
      )}
      {settings.panel}
      {ready && panel.open !== null && <PanelRouter open={panel.open} setOpen={panel.setOpen} onDef={onDef} suggestions={suggestions} />}
    </BuilderEnvProvider>
  );
}
