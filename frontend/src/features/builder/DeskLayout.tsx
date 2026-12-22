import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';

import type { BuilderDef } from '../../api/builder';
import type { DashboardFilter, FilterValues, Layout, Schema } from '../../api/types';
import { Button } from '../../components/Button';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { useIsPhone } from '../../components/useIsPhone';
import { t } from '../../i18n';
import { BuilderEnvProvider, type BuilderEnv } from './BuilderContext';
import { ColumnShelf } from './ColumnShelf';
import { hasTable } from './defOps';
import { DeskMore, StageLine, type MoreEntry } from './DeskMore';
import type { LabelIndex } from './labels';
import type { Missing } from './missing';
import { Panel, PanelBody } from './Panel';
import { PanelRouter, type OpenState } from './Panels';
import { pillKeyOf, type OpenPanel } from './panelState';
import { QuestionRows } from './QuestionPanel';
import { StepsLoading } from './StepSection';
import { TableStart } from './TableStart';
import { useValueSuggestions } from './useValueSuggestions';

export interface DeskControls {
  /** Opens the side panel's "الشكل" tab. */
  showShapes: () => void;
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
  /** The database select; null when there is nothing to choose. */
  database: ReactNode;
  /** The display settings, behind the "الشكل" tab. */
  display: ReactNode;
  /** The panel "المزيد" opened, between the rows and the answer. */
  drawer?: ReactNode;
  entries: readonly MoreEntry[];
  /** The answer under its one line of tools. */
  answer: (desk: DeskControls) => ReactNode;
  /** The answer is one figure alone, which takes the stage's wash. */
  figure: boolean;
  folded: boolean;
  onFold: () => void;
  /** Absent for whoever writes no SQL. */
  onSql: (() => void) | undefined;
  /** Undo and redo, for the start page. */
  startTools?: ReactNode;
}

type Side = 'columns' | 'shape';

const TAB =
  'flex-1 border-b-2 border-transparent py-2.25 text-control text-muted transition-colors duration-150 ease-standard hover:text-ink aria-selected:border-accent aria-selected:font-medium aria-selected:text-ink max-phone:min-h-11';

interface SidePanelProps {
  side: Side;
  onSide: (side: Side) => void;
  columns: ReactNode;
  display: ReactNode;
  database: ReactNode;
  className: string;
}

/**
 * "الأعمدة | الشكل": opening the display settings never hides the rows or the answer. A phone has no tabs: its
 * column strip opens the shelf, and "كل الأشكال" the display settings.
 */
function SidePanel({ side, onSide, columns, display, database, className }: SidePanelProps) {
  const phone = useIsPhone();
  const id = useId();
  const sides: Side[] = ['columns', 'shape'];
  const onKey = (event: KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = side === 'columns' ? 'shape' : 'columns';
    onSide(next);
    document.getElementById(`${id}-${next}-tab`)?.focus();
  };
  return (
    <aside aria-label={t('desk.side')} className={`flex min-h-0 min-w-0 flex-col bg-panel ${className}`}>
      {database}
      {!phone && <div role="tablist" aria-label={t('desk.side')} className="flex shrink-0 gap-2 border-b border-seam px-4 max-phone:px-3.5">
        {sides.map((value) => (
          <button key={value} type="button" role="tab" id={`${id}-${value}-tab`} data-side-tab={value} aria-selected={side === value}
            aria-controls={`${id}-${value}`} tabIndex={side === value ? 0 : -1} onClick={() => onSide(value)} onKeyDown={onKey} className={TAB}>
            {t(value === 'columns' ? 'builder.columns_title' : 'desk.shape_tab')}
          </button>
        ))}
      </div>}
      {phone ? columns : <>
        {/* The shelf keeps its head and foot in place and scrolls its columns, so it needs a height of its own. */}
        <div role="tabpanel" id={`${id}-columns`} aria-labelledby={`${id}-columns-tab`} hidden={side !== 'columns'} className="flex min-h-0 flex-1 flex-col [&[hidden]]:hidden">{columns}</div>
        <div role="tabpanel" id={`${id}-shape`} aria-labelledby={`${id}-shape-tab`} hidden={side !== 'shape'} className="min-h-0 overflow-auto">{side === 'shape' && display}</div>
      </>}
    </aside>
  );
}

/** What every part of the desk reads, once the tables are here. */
function builderOf(props: DeskLayoutProps): BuilderEnv | null {
  const { def, schema, labels, filters, projectId, admin, limited = false, values, onDef } = props;
  return schema.data === undefined ? null : { def, schema: schema.data, labels, filters, projectId, admin, limited, values, onDef };
}

function useOpenPanel() {
  const [open, setOpen] = useState<OpenState | null>(null);
  const onOpen: OpenPanel = (state, anchor) => {
    // A second press on the pill whose editor is open closes it.
    setOpen((current) => (current !== null && pillKeyOf(current.state) !== null && pillKeyOf(current.state) === pillKeyOf(state) ? null : { state, anchor }));
  };
  return { open, setOpen, onOpen, openKey: pillKeyOf(open?.state ?? null) };
}

/** With no table chosen the desk gives way to the start page. */
function Start({ props, ready }: { props: DeskLayoutProps; ready: boolean }) {
  const head = <>{props.database}{props.startTools}</>;
  return (
    <div className="desk min-h-0 overflow-auto max-phone:overflow-visible">
      {ready ? (
        <TableStart onSql={props.onSql} head={head} />
      ) : (
        <>
          {head}
          <div className="p-4"><QueryView query={props.schema} loading={<Skeleton lines={8} />}>{() => null}</QueryView></div>
        </>
      )}
    </div>
  );
}

const SHAPES: Record<Layout, { frame: string; card: string; main: string }> = {
  seamed: { frame: '', card: 'border-seam', main: '' },
  spaced: { frame: 'gap-3 p-3', card: 'rounded-sheet border border-seam', main: 'gap-3' },
};

/** The four rows, and what stands in their place while the tables are read. */
function RowsCard({ props, ready, panel }: { props: DeskLayoutProps; ready: boolean; panel: ReturnType<typeof useOpenPanel> }) {
  const { shape, folded, onFold, missing } = props;
  const seamed = shape === 'seamed';
  return (
    <div className={`shrink-0 bg-panel ${SHAPES[shape].card} ${seamed ? 'border-b' : ''}`}>
      {!ready ? (
        <div className={props.schema.isError ? 'p-4' : ''}><QueryView query={props.schema} loading={<StepsLoading />}>{() => null}</QueryView></div>
      ) : folded ? (
        <div className="px-4 py-2"><Button onClick={onFold}>{t('builder.expand')}</Button></div>
      ) : (
        <div className={seamed ? '' : 'overflow-hidden rounded-sheet'}>
          <StageLine />
          <QuestionRows openKey={panel.openKey} onOpen={panel.onOpen} missing={missing} />
        </div>
      )}
    </div>
  );
}

/** "كل الأشكال" opens the side panel's second tab, and on a phone a sheet with the same settings. */
function useDisplaySettings(display: ReactNode, root: RefObject<HTMLDivElement | null>) {
  const [side, setSide] = useState<Side>('columns');
  const [sheet, setSheet] = useState<HTMLElement | null>(null);
  const phone = useIsPhone();
  const show = () => {
    if (phone) {
      setSheet(document.activeElement instanceof HTMLElement ? document.activeElement : null);
      return;
    }
    setSide('shape');
    root.current?.querySelector<HTMLElement>('[data-side-tab="shape"]')?.focus();
  };
  const panel = phone && sheet !== null && (
    <Panel title={t('desk.shape_tab')} anchor={sheet} onClose={() => setSheet(null)}>
      <PanelBody>{display}</PanelBody>
    </Panel>
  );
  return { side, setSide, show, panel };
}

/** The start page is gone with the button that was pressed, so focus goes on to the columns of the chosen table. */
function useFocusShelf(chosen: boolean, root: RefObject<HTMLDivElement | null>) {
  const was = useRef(chosen);
  useEffect(() => {
    if (chosen && !was.current && document.activeElement === document.body) {
      // The shelf's search, or on a phone's strip its first column: a search field there would raise the keyboard.
      const shelf = root.current?.querySelector('aside');
      (shelf?.querySelector<HTMLElement>('input') ?? shelf?.querySelector<HTMLElement>('[data-column], button'))?.focus();
    }
    was.current = chosen;
  }, [chosen, root]);
}

/**
 * The desk (DESIGN.md, Question builder): the column shelf or the display settings at inline-start, the four rows,
 * and the answer under them. The open editor, its suggestions and the environment sit above the shelf and the rows.
 */
export default function DeskLayout(props: DeskLayoutProps) {
  const { def, shape, missing, onDef, folded, onFold } = props;
  const panel = useOpenPanel();
  const suggestions = useValueSuggestions(props.projectId, props.admin);
  const root = useRef<HTMLDivElement>(null);
  const settings = useDisplaySettings(props.display, root);
  useFocusShelf(hasTable(def), root);
  const builder = builderOf(props);
  const ready = builder !== null;
  const style = SHAPES[shape];
  const more = ready ? <DeskMore entries={props.entries} blocked={missing.length > 0 && !def.source} folded={folded} onFold={onFold} /> : null;
  return (
    <BuilderEnvProvider value={builder}>
      {!hasTable(def) ? <Start props={props} ready={ready} /> : (
        // The rows fold into one column by the desk's own width, not the window's.
        <div ref={root} data-shape={shape} className="desk @container min-h-0 min-w-0">
          <div className={`grid h-full min-h-0 grid-cols-[304px_minmax(0,1fr)] max-sheet:grid-cols-[272px_minmax(0,1fr)] max-phone:flex max-phone:h-auto max-phone:flex-col ${style.frame}`}>
            <SidePanel side={settings.side} onSide={settings.setSide} database={props.database} display={props.display}
              className={`${style.card} ${shape === 'seamed' ? 'border-e max-phone:border-e-0 max-phone:border-b' : ''}`}
              columns={ready ? <ColumnShelf onOpen={panel.onOpen} missing={missing} /> : <div className="p-4"><Skeleton lines={6} /></div>} />
            <div className={`flex min-h-0 min-w-0 flex-col overflow-auto max-phone:overflow-visible ${style.main}`}>
              <RowsCard props={props} ready={ready} panel={panel} />
              {props.drawer}
              <div data-shape={shape} data-figure={props.figure ? '' : undefined}
                className={`answer-stage flex min-h-90 flex-1 flex-col overflow-hidden max-phone:flex-none max-phone:overflow-visible ${props.figure ? '' : 'bg-panel'}`}>
                {props.answer({ showShapes: settings.show, more })}
              </div>
            </div>
          </div>
        </div>
      )}
      {settings.panel}
      {ready && panel.open !== null && <PanelRouter open={panel.open} setOpen={panel.setOpen} onDef={onDef} suggestions={suggestions} />}
    </BuilderEnvProvider>
  );
}
