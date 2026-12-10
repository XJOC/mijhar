import type { IconName } from '../../components/icons';
import { t, type MessageKey } from '../../i18n';
import { folderOf, type FolderPath } from '../workspace/treeModel';
import type { CardChoice, NewChoices } from './newChoices';

export interface NewItem {
  key: 'dashboard' | 'card' | 'folder';
  icon: IconName;
  label: string;
  /** The second line: where the new thing will land, or why it cannot be made here. */
  line: string;
  disabled: boolean;
}

/** "في مشروع المتجر" for a top folder, "في مجلد المبيعات" under one. */
export function intoFolder(path: FolderPath): string {
  return t(path.length === 1 ? 'new.in_project' : 'new.in_folder').replace('{name}', folderOf(path).name);
}

const CARD_LINE: Record<Exclude<CardChoice['state'], 'ready'>, MessageKey> = {
  closed: 'new.card_closed',
  forbidden: 'new.card_forbidden',
};

function cardItem(card: CardChoice): NewItem {
  const line = card.state === 'ready' ? t('new.card_ready').replace('{name}', card.title) : t(CARD_LINE[card.state]);
  return { key: 'card', icon: 'sql', label: t('new.card'), line, disabled: card.state !== 'ready' };
}

export function newItems(choices: NewChoices): NewItem[] {
  const { dashboardFolder, folder } = choices;
  const dashboard: NewItem = {
    key: 'dashboard',
    icon: 'gridPlus',
    label: t('browse.new_dashboard'),
    line: dashboardFolder === undefined ? t('new.no_folder') : intoFolder(dashboardFolder),
    disabled: dashboardFolder === undefined,
  };
  const items = [dashboard, cardItem(choices.card)];
  if (folder !== null) {
    // With no folder yet, the first one is a project.
    const line = folder.preset === undefined ? t('new.folder_top') : intoFolder(folder.preset);
    items.push({ key: 'folder', icon: 'folder', label: t('browse.new_folder'), line, disabled: false });
  }
  return items;
}
