import type { WorkspaceDatabase, WrittenRole } from '../../../api/types';
import { t } from '../../../i18n';
import type { FolderIndex } from '../roles/folderIndex';
import { grantsOf } from '../roles/grants';
import { oneLine } from '../roles/sentence';

/** What each role gives, in one line, by id. Worked out once for the screen, not once for each person. */
export function roleSentences(index: FolderIndex, databases: readonly WorkspaceDatabase[], roles: readonly WrittenRole[]): ReadonlyMap<number, string> {
  return new Map(roles.map((role) => [role.id, role.is_admin ? t('roles.everything') : oneLine(index, databases, grantsOf(role))]));
}
