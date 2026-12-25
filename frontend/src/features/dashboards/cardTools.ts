import type { CardAlerts, Widget } from '../../api/types';
import { buttonClass } from '../../components/Button';
import type { IconName } from '../../components/icons';
import { t } from '../../i18n';
import type { FileFormat } from '../export/receipt';

/** What every card action shows, as an icon button in the header or as a row in the phone menu. */
interface ToolFace {
  label: string;
  icon: IconName;
}

/** Opens the card editor, or the page of the saved question the card shows. A link, so it can open in a new tab. */
export interface LinkTool extends ToolFace {
  id: 'edit' | 'question';
  to: string;
}

/** Stands where "edit" would be when the card is locked against this builder, and says why. */
export interface LockTool extends ToolFace {
  id: 'locked';
  reason: string;
}

/** Acts on the card where it stands. */
export interface ActionTool extends ToolFace {
  id: 'refresh' | 'save';
  onSelect: () => void;
  disabled: boolean;
  /** The icon turns while the result reloads. */
  spinning: boolean;
}

/** One file format a card or a question can be downloaded as. */
export interface FormatChoice {
  id: FileFormat;
  /** The format's own name, set in Latin, and its extension (docs/design/share.md, "Card tools"). */
  name: string;
  extension: string;
  /** The phone menu's row: "تنزيل CSV". */
  label: string;
  onSelect: () => void;
}

/** One button that opens the formats; a third format is one more entry in `formats`. */
export interface DownloadTool extends ToolFace {
  id: 'download';
  disabled: boolean;
  formats: FormatChoice[];
}

/**
 * The bell, for admins on a card that runs a query. A card with no alert opens the editor straight away; a card
 * with alerts opens a menu of them, with a way to add one (docs/design/alerts.md, "Entry from the card").
 */
export interface AlertTool extends ToolFace {
  id: 'alert';
  widgetId: number;
  /** The card's title, for the menu's heading. */
  cardTitle: string;
  summary: CardAlerts;
  /** The editor for a new alert on this card, with the dashboard's filters copied in. */
  newTo: string;
  /** The filters the new alert would take, in words, for the menu item's second line. */
  filtersNote: string;
}

export type CardTool = LinkTool | LockTool | ActionTool | DownloadTool | AlertTool;

/** What the card knows about its result and export, as plain values. */
export interface CardToolState {
  /** Set for whoever may edit the card: the card editor's address. */
  editTo: string | undefined;
  /** Why a builder may not edit it; only when `editTo` is not set. */
  locked?: string | undefined;
  /** The page of the saved question the card shows, for who sees its folder. */
  questionTo?: string | undefined;
  /** Saves the card's query as a question; set for who may. */
  onSave?: (() => void) | undefined;
  onRefresh: () => void;
  refreshing: boolean;
  fetching: boolean;
  /** Downloads the CSV; absent on a card whose result stays on the screen, which then offers no download at all. */
  onExport: (() => void) | undefined;
  /** Downloads the workbook; absent where the tools only draw (the editor's preview). */
  onExportXlsx?: (() => void) | undefined;
  /** Downloads the PDF; absent where the tools only draw (the editor's preview). */
  onExportPdf?: (() => void) | undefined;
  exporting: boolean;
  /** The run was refused for this user (403): refresh and CSV would be refused too. */
  forbidden: boolean;
  /** Set for admins on a card that runs a query. */
  alert?: Omit<AlertTool, 'id' | 'label' | 'icon'> | undefined;
}

const ACTION =
  'inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-sm border border-transparent font-medium text-ink-2 no-underline transition-colors duration-150 ease-standard hover:bg-nav-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-60';

// Where the row has no room for a line of them, an action is a column of it, the icon over its word (`stacked`, tokens.css).
const COLUMN =
  'stacked:h-auto stacked:min-h-12 stacked:w-full stacked:flex-col stacked:gap-0.5 stacked:px-1 stacked:text-center stacked:text-label stacked:whitespace-normal';

/** A named action in a page's row of them (a dashboard's head, a question's, the enlarged card's): icon and word, quiet until hover. */
export const NAMED_ACTION = `${ACTION} h-control gap-1.75 px-2.75 text-control ${COLUMN}`;

/** The one action that leads such a row: the page's primary. */
export const LEADING_ACTION = `${buttonClass('primary')} me-1.5 no-underline stacked:me-0 ${COLUMN}`;

/** Around a menu's "…" in such a row: its own trigger is sized for a tile or a list, and here it is one of the actions. */
export const MORE_ACTION =
  'flex justify-center [&>div>button]:size-control stacked:min-w-11 stacked:items-stretch stacked:[&>div]:w-full stacked:[&>div>button]:h-full stacked:[&>div>button]:w-full';

/**
 * A row of them: on a phone one line of columns as wide as their words, which wrap before they leave the page. Where
 * the words are short, six of them leave "refresh" no room to write its time, which its name still says.
 */
export const NAMED_ACTIONS =
  'flex flex-wrap items-center gap-0.5 stacked:grid stacked:w-full stacked:auto-cols-[minmax(0,auto)] stacked:grid-flow-col stacked:items-stretch stacked:gap-x-0 short-words:has-[>:nth-child(6)]:[&_time]:hidden';

/** The room a page's name takes beside its actions: its own length on one line, past which the actions go under it. */
export const NAME_ROOM = 'min-w-0 max-w-full grow';

/** The same alone beside a title, or as one of a few choices: its icon and word stay on one line on phones too. */
export const LINE_ACTION = `${ACTION} h-control gap-1.75 px-2.75 text-control`;

/** The card editor's address; the dashboard id tells the editor which board the card sits on. */
export function cardEditorPath(widget: Pick<Widget, 'id' | 'dashboard_id'>): string {
  return `/cards/${String(widget.id)}/edit?dashboard=${String(widget.dashboard_id)}`;
}

/**
 * The card's actions in the one order both the header and the menu use
 * (DESIGN.md, Header): edit card (or its lock), the card's question (open it, or save it as one), refresh, the
 * download menu, then the bell.
 */
export function cardTools(state: CardToolState): CardTool[] {
  const tools: CardTool[] = [];
  if (state.editTo !== undefined) {
    tools.push({ id: 'edit', label: t('widget.edit'), icon: 'build', to: state.editTo });
  } else if (state.locked !== undefined) {
    tools.push({ id: 'locked', label: t('lock.card_label'), icon: 'lock', reason: state.locked });
  }
  if (state.questionTo !== undefined) {
    tools.push({ id: 'question', label: t('question.open'), icon: 'open', to: state.questionTo });
  }
  if (state.forbidden) {
    return tools;
  }
  if (state.onSave !== undefined) {
    tools.push({ id: 'save', label: t('question.save_card'), icon: 'bookmarkPlus', onSelect: state.onSave, disabled: false, spinning: false });
  }
  tools.push({
    id: 'refresh',
    label: state.refreshing ? t('widget.refreshing') : t('widget.refresh'),
    icon: 'refresh',
    onSelect: state.onRefresh,
    disabled: state.fetching,
    spinning: state.refreshing,
  });
  if (state.onExport !== undefined) {
    tools.push({
      id: 'download',
      label: state.exporting ? t('widget.exporting') : t('download.menu'),
      icon: 'download',
      disabled: state.exporting,
      formats: [
        { id: 'csv', name: 'CSV', extension: '.csv', label: t('widget.download_csv'), onSelect: state.onExport },
        { id: 'xlsx', name: 'Excel', extension: '.xlsx', label: t('widget.download_xlsx'), onSelect: state.onExportXlsx ?? (() => undefined) },
        { id: 'pdf', name: 'PDF', extension: '.pdf', label: t('widget.download_pdf'), onSelect: state.onExportPdf ?? (() => undefined) },
      ],
    });
  }
  if (state.alert !== undefined) {
    tools.push({ id: 'alert', label: state.alert.summary.count === 0 ? t('alert.bell_new') : t('alert.bell'), icon: 'bell', ...state.alert });
  }
  return tools;
}
