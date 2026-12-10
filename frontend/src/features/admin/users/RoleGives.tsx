import { useMemo } from 'react';

import type { WrittenRole } from '../../../api/types';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { useWorkspaceTree } from '../../workspace/useWorkspaceTree';
import { indexFolders } from '../roles/folderIndex';
import { grantsOf } from '../roles/grants';
import { oneLine } from '../roles/sentence';
import type { RoleChoice } from './userInput';

/** Under the add form: what the chosen role gives, before the person has it. */
export function RoleGives({ choice, roles }: { choice: RoleChoice; roles: readonly WrittenRole[] }) {
  // The sidebar already holds the tree; this reads the same answer.
  const tree = useWorkspaceTree();
  const index = useMemo(() => (tree.data === undefined ? undefined : indexFolders(tree.data.projects)), [tree.data]);
  const role = roles.find((item) => item.id === choice);
  let text: string | null = null;
  if (choice === 'admin') {
    text = t('users.gives_admin');
  } else if (choice === 'viewer') {
    text = t('users.gives_viewer');
  } else if (role !== undefined && tree.data !== undefined && index !== undefined) {
    text = fill(t('users.gives_role'), { name: role.name, gives: oneLine(index, tree.data.databases, grantsOf(role)) });
  }
  return (
    text !== null && (
      <p className="flex items-start gap-2 text-label text-ink-2">
        <Icon name="badge" size={14} className="mt-0.75 text-muted" />
        <span className="text-pretty">{text}</span>
      </p>
    )
  );
}
