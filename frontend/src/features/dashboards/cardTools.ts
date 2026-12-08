import type { Widget } from '../../api/types';
import type { IconName } from '../../components/icons';
import { t } from '../../i18n';

/** What every card action shows, as an icon button in the header or as a row in the phone menu. */
interface ToolFace {
  label: string;
  icon: IconName;
}

/** Opens the card editor. A link, so it can open in a new tab like any other. */
export interface LinkTool extends ToolFace {
  id: 'edit';
  to: string;
}

/** Acts on the card where it stands. */
export interface ActionTool extends ToolFace {
  id: 'refresh' | 'csv';
  onSelect: () => void;
  disabled: boolean;
  /** The icon turns while the result reloads. */
  spinning: boolean;
}

export type CardTool = LinkTool | ActionTool;

/** What the card knows about its result and export, as plain values. */
export interface CardToolState {
  /** Set for admins: the card editor's address. */
  editTo: string | undefined;
  onRefresh: () => void;
  refreshing: boolean;
  fetching: boolean;
  onExport: () => void;
  exporting: boolean;
  /** The run was refused for this user (403): refresh and CSV would be refused too. */
  forbidden: boolean;
}

/** The card editor's address; the dashboard id tells the editor which board the card sits on. */
export function cardEditorPath(widget: Pick<Widget, 'id' | 'dashboard_id'>): string {
  return `/admin/widgets/${String(widget.id)}?dashboard=${String(widget.dashboard_id)}`;
}

/**
 * The card's actions in the one order both the header and the menu use
 * (DESIGN.md, Header): edit card for admins, then refresh, then CSV.
 */
export function cardTools(state: CardToolState): CardTool[] {
  const tools: CardTool[] = [];
  if (state.editTo !== undefined) {
    tools.push({ id: 'edit', label: t('widget.edit'), icon: 'edit', to: state.editTo });
  }
  if (state.forbidden) {
    return tools;
  }
  tools.push(
    {
      id: 'refresh',
      label: state.refreshing ? t('widget.refreshing') : t('widget.refresh'),
      icon: 'refresh',
      onSelect: state.onRefresh,
      disabled: state.fetching,
      spinning: state.refreshing,
    },
    {
      id: 'csv',
      label: state.exporting ? t('widget.exporting') : t('widget.export_csv'),
      icon: 'download',
      onSelect: state.onExport,
      disabled: state.exporting,
      spinning: false,
    },
  );
  return tools;
}
