import type { WorkspaceDatabase } from '../../../api/types';
import { plural, t } from '../../../i18n';
import { joinList } from '../../../i18n/list';
import { fill } from '../../dashboards/drill';
import type { FolderIndex } from './folderIndex';
import { accessMap, accessOf, type FolderAccess, type Grants } from './grants';
import { quotedList } from './sentence';

/** The highest folders where `lost` holds: what is under them is said by saying them. */
function highest(index: FolderIndex, lost: (id: number) => boolean): string[] {
  return index.ids.flatMap((id) => {
    const node = index.nodes.get(id);
    return node !== undefined && lost(id) && (node.parent === null || !lost(node.parent)) ? [node.name] : [];
  });
}

function folderWords(names: readonly string[]): string {
  return names.length > 2 ? plural('roles.lost_folders', names.length, String(names.length)) : quotedList(names);
}

/** What a save would take from those who hold the role, each part as a phrase; empty when nothing. */
export function lossesOf(index: FolderIndex, databases: readonly WorkspaceDatabase[], saved: Grants, draft: Grants): string[] {
  const before = accessMap(index, saved.folders);
  const after = accessMap(index, draft.folders);
  const changed = (from: (access: FolderAccess) => boolean, to: (access: FolderAccess) => boolean) => highest(index, (id) => from(accessOf(before, id)) && to(accessOf(after, id)));
  const seeing = changed((access) => access.level !== 'no', (access) => access.level === 'no');
  const building = changed((access) => access.level === 'build', (access) => access.level === 'view');
  const sql = databases.filter(({ id }) => saved.databases.has(id) && !saved.builderOnly.has(id) && draft.builderOnly.has(id)).map((db) => db.name);
  const browsing = databases.filter((database) => saved.databases.has(database.id) && !draft.databases.has(database.id)).map((database) => database.name);
  return [
    ...(seeing.length > 0 ? [fill(t('roles.lose_see'), { names: folderWords(seeing) })] : []),
    ...(building.length > 0 ? [fill(t('roles.lose_build'), { names: folderWords(building) })] : []),
    ...(sql.length > 0 ? [fill(t('roles.lose_sql'), { names: quotedList(sql) })] : []),
    ...(browsing.length > 0 ? [fill(t('roles.lose_browse'), { names: quotedList(browsing) })] : []),
  ];
}

/** "On save, 3 people lose …"; empty when no one holds the role or nothing is lost. */
export function lossSentence(holders: number, lost: readonly string[]): string {
  return holders === 0 || lost.length === 0 ? '' : fill(plural('roles.loses', holders, String(holders)), { lost: joinList(lost) });
}
