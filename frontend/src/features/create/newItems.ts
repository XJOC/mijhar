import type { IconName } from '../../components/icons';
import { t } from '../../i18n';
import { folderOf } from '../workspace/treeModel';
import { newCardAddress, newQuestionAddress, type NewChoices } from './newChoices';

export interface NewItem {
  key: 'dashboard' | 'question' | 'sql' | 'draft' | 'card' | 'folder';
  icon: IconName;
  label: string;
  /** Why it cannot be made here; the item is then off. */
  shut?: string | undefined;
}

/**
 * The menu's groups, a seam between them: a card for the board on screen, then what is made in a folder, which its own
 * dialog names, then a draft. Away from a board there is no card to offer.
 */
export function newItems(choices: NewChoices, hasActiveDatabase: boolean, allowSql = true): NewItem[][] {
  const { card, dashboardFolder, folder, question } = choices;
  const shut = dashboardFolder === undefined ? t('new.no_folder') : undefined;
  const cardItem: NewItem = { key: 'card', icon: 'plus', label: t('new.card'), shut: card.state === 'forbidden' ? t('new.card_forbidden') : undefined };
  const made: NewItem[] = [
    { key: 'dashboard', icon: 'gridPlus', label: t('find.kind_dashboard'), shut },
    // With no folder yet, the first one is a project, which only the admin gets this far without.
    { key: 'folder', icon: 'folder', label: t(folder.parents.length === 0 ? 'find.kind_project' : 'find.kind_folder') },
  ];
  if (question !== null) {
    const sql: NewItem = { key: 'sql', icon: 'sql', label: t('new.sql'), shut };
    made.unshift({ key: 'question', icon: 'bookmark', label: t('question.new'), shut }, ...(allowSql ? [sql] : []));
  }
  const draft: NewItem = { key: 'draft', icon: 'upload', label: t('draft.title'), shut };
  return [card.state === 'closed' ? [] : [cardItem], made, question !== null && hasActiveDatabase ? [draft] : []].filter((group) => group.length > 0);
}

/** The address a navigation item opens, or null for items that open a dialog or cannot run. */
export function newItemAddress(
  item: Pick<NewItem, 'key' | 'shut'>,
  choices: NewChoices,
  here: { pathname: string; search: string },
  source?: { databaseId: number; table: string | null },
): string | null {
  if (item.shut !== undefined) {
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
