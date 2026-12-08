import type { IconName } from '../../components/icons';
import { t } from '../../i18n';

export type CardToolId = 'sql' | 'refresh' | 'csv';

/** One card action, drawn as an icon button in the header or as a row in the phone menu. */
export interface CardTool {
  id: CardToolId;
  label: string;
  icon: IconName;
  onSelect: () => void;
  disabled: boolean;
  /** Whether the query is open beside the board; undefined for tools that are not toggles. */
  pressed: boolean | undefined;
  /** The icon turns while the result reloads. */
  spinning: boolean;
}

/** What the card knows about its result and export, as plain values. */
export interface CardToolState {
  /** Set for admins; opens the card's query beside the board. */
  onShowSql: (() => void) | undefined;
  selected: boolean;
  onRefresh: () => void;
  refreshing: boolean;
  fetching: boolean;
  onExport: () => void;
  exporting: boolean;
  /** The run was refused for this user (403): refresh and CSV would be refused too. */
  forbidden: boolean;
}

/**
 * The card's actions in the one order both the header and the menu use
 * (DESIGN.md, Header): the query for admins, then refresh, then CSV.
 */
export function cardTools(state: CardToolState): CardTool[] {
  const tools: CardTool[] = [];
  if (state.onShowSql !== undefined) {
    tools.push({
      id: 'sql',
      label: t('widget.show_sql'),
      icon: 'sql',
      onSelect: state.onShowSql,
      disabled: false,
      pressed: state.selected,
      spinning: false,
    });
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
      pressed: undefined,
      spinning: state.refreshing,
    },
    {
      id: 'csv',
      label: state.exporting ? t('widget.exporting') : t('widget.export_csv'),
      icon: 'download',
      onSelect: state.onExport,
      disabled: state.exporting,
      pressed: undefined,
      spinning: false,
    },
  );
  return tools;
}
