import { useEffect, useId, useRef, useState, type RefObject } from 'react';

import type { DashboardView, FilterValues, Tab } from '../../api/types';
import { buttonClass } from '../../components/Button';
import { Icon } from '../../components/icons';
import { FLOATING } from '../../components/menu';
import { t } from '../../i18n';
import { hasTabs } from '../dashboards/tabs';
import { countScope, exportScope, type ExportScope } from './scope';
import type { ExportFormat } from './useExportJob';
import { Segmented } from './Segmented';
import { cardsSummary, filtersSummary } from './summary';

/** The formats an export can make. A third format is one more entry here, and its text in the two message files. */
const FORMATS = [
  { id: 'pdf', name: 'PDF', hint: 'export.format_pdf_hint', prep: 'export.prep_pdf', run: 'export.run_pdf' },
  { id: 'xlsx', name: 'Excel', hint: 'export.format_xlsx_hint', prep: 'export.prep_xlsx', run: 'export.run_xlsx' },
] as const satisfies readonly { id: ExportFormat; name: string; hint: string; prep: string; run: string }[];
type FormatId = ExportFormat;

// The last format chosen, kept while the page stays open (docs/design/share.md, "Export panel").
let lastFormat: FormatId = 'pdf';

interface ExportPanelProps {
  dashboard: Pick<DashboardView, 'title' | 'tabs' | 'widgets' | 'filters'>;
  /** The open tab; null on a dashboard without tabs. */
  openTab: Tab | null;
  /** The applied filters: a value typed and not yet applied is not in the file. */
  applied: FilterValues;
  busy: boolean;
  /** How the button that opens the panel looks among the head's actions. */
  triggerClassName?: string;
  onStart: (format: FormatId, openTabId: number | null) => void;
}

function Summary({ rows }: { rows: readonly (readonly [string, string])[] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-seam pt-3.5 text-label">
      {rows.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="text-muted">{name}</dt>
          <dd className="min-w-0 text-ink-2 text-pretty">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Closes the panel on Escape, giving focus back to the button, and on a click outside it. */
function useDismiss(open: boolean, close: () => void, root: RefObject<HTMLDivElement | null>, button: RefObject<HTMLButtonElement | null>) {
  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
        button.current?.focus();
      }
    };
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && root.current?.contains(event.target) !== true) {
        close();
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open, close, root, button]);
}

// A popover under the button above 760px; a bottom sheet over a scrim below it (docs/design/share.md, "Panels and sheets").
const PANEL = `absolute end-0 top-full z-30 mt-1.5 flex w-95 flex-col gap-3.5 ${FLOATING} p-4 pt-3 max-phone:fixed max-phone:inset-x-0 max-phone:top-auto max-phone:bottom-0 max-phone:z-50 max-phone:mt-0 max-phone:max-h-[86vh] max-phone:w-auto max-phone:overflow-auto max-phone:rounded-t-sheet max-phone:rounded-b-none`;

interface SheetProps extends Omit<ExportPanelProps, 'busy' | 'triggerClassName'> {
  id: string;
  disabled: boolean;
  onClose: () => void;
}

function Head({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <header className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-title font-semibold">{t('export.panel_title')}</h2>
        <p className="truncate text-label text-muted">{title}</p>
      </div>
      <button type="button" aria-label={t('receipt.close')} onClick={onClose} className="hidden size-10 shrink-0 place-items-center rounded-sm text-ink-2 hover:bg-nav-hover max-phone:grid">
        <Icon name="close" />
      </button>
    </header>
  );
}

/** The panel's content: format, scope, what the file will hold, and the buttons. */
function Sheet({ id, dashboard, openTab, applied, disabled, onStart, onClose }: SheetProps) {
  const [format, setFormat] = useState<FormatId>(lastFormat);
  const [scope, setScope] = useState<ExportScope>('all');
  const tabbed = hasTabs(dashboard.tabs);
  const openId = tabbed && scope === 'open' ? (openTab?.id ?? null) : null;
  const inScope = exportScope(dashboard, openId);
  const chosen = FORMATS.find((one) => one.id === format) ?? FORMATS[0];
  const count = countScope(inScope);
  // A workbook holds query cards only: text and heading cards have no rows.
  const empty = format === 'xlsx' ? count.queries === 0 : inScope.every((entry) => entry.widgets.length === 0);
  const scopes = [
    { id: 'all', label: t('export.scope_all') },
    { id: 'open', label: t('export.scope_open') },
  ] as const;

  return (
    <>
      <div aria-hidden="true" className="hidden max-phone:fixed max-phone:inset-0 max-phone:z-40 max-phone:block max-phone:backdrop-brightness-50" />
      <div id={id} role="dialog" aria-label={t('export.panel_title')} className={PANEL}>
        <div className="mx-auto hidden h-1 w-9 rounded-full bg-seam-strong max-phone:block" aria-hidden="true" />
        <Head title={dashboard.title} onClose={onClose} />
        <Segmented label={t('export.format')} value={format} options={FORMATS.map((one) => ({ id: one.id, label: one.name }))} onChange={(next) => {
            lastFormat = next;
            setFormat(next);
          }}
        />
        <p className="-mt-1.5 text-label text-muted text-pretty">{t(chosen.hint)}</p>
        {tabbed && <Segmented label={t('export.scope')} value={scope} options={scopes} onChange={setScope} />}
        <Summary
          rows={[
            [t('export.summary_cards'), cardsSummary(count, scope === 'open' ? openTab : null, tabbed)],
            [t('export.summary_filters'), filtersSummary(dashboard.filters, applied)],
            [t('export.summary_prep'), t(chosen.prep)],
          ]}
        />
        <div className="flex flex-wrap items-center gap-2 max-phone:flex-col-reverse max-phone:items-stretch">
          <button
            type="button"
            disabled={disabled || empty}
            onClick={() => {
              onClose();
              onStart(format, openId);
            }}
            className={`${buttonClass('primary')} max-phone:h-11`}
          >
            {t(chosen.run)}
          </button>
          <button type="button" onClick={onClose} className={`${buttonClass()} max-phone:h-11`}>
            {t('export.cancel')}
          </button>
          {empty && <p className="w-full text-label text-muted">{t(format === 'xlsx' ? 'export.no_query_cards' : 'export.no_cards')}</p>}
        </div>
      </div>
    </>
  );
}

/**
 * "تصدير": the button on the dashboard header and the panel it opens, where the
 * format, the scope and what the file will hold are chosen before anything runs.
 */
export function ExportPanel({ busy, triggerClassName = buttonClass(), ...rest }: ExportPanelProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  useDismiss(open, close, root, button);

  return (
    <div ref={root} className="relative">
      <button ref={button} type="button" title={t('export.open')} aria-haspopup="dialog" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)} className={triggerClassName}>
        <Icon name="download" />
        {t('result.download')}
      </button>
      {open && <Sheet id={panelId} disabled={busy} onClose={close} {...rest} />}
    </div>
  );
}
