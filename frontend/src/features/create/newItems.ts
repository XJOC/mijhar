import type { IconName } from '../../components/icons';
import { t, type MessageKey } from '../../i18n';
import { folderOf, type FolderPath } from '../workspace/treeModel';
import { newCardAddress, newQuestionAddress, type CardChoice, type NewChoices } from './newChoices';

export interface NewItem {
  key: 'dashboard' | 'question' | 'sql' | 'draft' | 'card' | 'folder';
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

function questionItems(question: NewChoices['question']): NewItem[] {
  if (question === null) {
    return [];
  }
  const { folder } = question;
  const line = folder === undefined ? t('new.no_folder') : intoFolder(folder);
  return [
    { key: 'question', icon: 'bookmark', label: t('question.new'), line, disabled: folder === undefined },
    { key: 'sql', icon: 'sql', label: t('new.sql'), line, disabled: folder === undefined },
  ];
}

export function newItems(choices: NewChoices, hasActiveDatabase: boolean, allowSql = true): NewItem[] {
  const { dashboardFolder, folder } = choices;
  const dashboard: NewItem = {
    key: 'dashboard',
    icon: 'gridPlus',
    label: t('browse.new_dashboard'),
    line: dashboardFolder === undefined ? t('new.no_folder') : intoFolder(dashboardFolder),
    disabled: dashboardFolder === undefined,
  };
  // With no folder yet, the first one is a project, which only the admin gets this far without.
  const label = t(folder.parents.length === 0 ? 'browse.new_project' : 'browse.new_folder');
  const line = folder.preset === undefined ? t('new.folder_top') : intoFolder(folder.preset);
  const items = [dashboard, ...questionItems(choices.question).filter((item) => allowSql || item.key !== 'sql')];
  if (choices.question !== null && hasActiveDatabase) {
    const disabled = choices.question.folder === undefined;
    items.push({ key: 'draft', icon: 'upload', label: t('draft.title'), line: t(disabled ? 'new.no_folder' : 'draft.menu'), disabled });
  }
  return [...items, cardItem(choices.card), { key: 'folder', icon: 'folder', label, line, disabled: false }];
}

/** The address a navigation item opens, or null for items that open a dialog or cannot run. */
export function newItemAddress(
  item: Pick<NewItem, 'key' | 'disabled'>,
  choices: NewChoices,
  here: { pathname: string; search: string },
  source?: { databaseId: number; table: string | null },
): string | null {
  if (item.disabled) {
    return null;
  }
  if (item.key === 'card') {
    return choices.card.state === 'ready' ? newCardAddress(choices.card.dashboardId, here) : null;
  }
  if ((item.key === 'question' || item.key === 'sql') && choices.question?.folder !== undefined) {
    return newQuestionAddress(folderOf(choices.question.folder).id, { ...source, sql: item.key === 'sql' });
  }
  return null;
}
