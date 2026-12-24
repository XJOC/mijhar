import { useEffect, useRef } from 'react';
import { Link } from 'react-router';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { NAMED_ACTION } from '../dashboards/cardTools';
import { authorable } from '../questions/access';
import { buildsSomewhere } from '../workspace/treeModel';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { builderPath } from './builderLink';
import { LABELS_PANEL_ID } from './LazyLabelsPanel';

interface AdminActionsProps {
  projectId: number;
  table: string;
  editing: boolean;
  onToggleEditing: () => void;
}

/** Naming the table and its columns, which is the admin's. */
function NamesButton({ editing, onToggleEditing }: Pick<AdminActionsProps, 'editing' | 'onToggleEditing'>) {
  const holder = useRef<HTMLSpanElement>(null);
  const wasEditing = useRef(false);
  // Closing the form unmounts the field that had focus; focus goes back to the button that opened it.
  useEffect(() => {
    if (wasEditing.current && !editing) {
      holder.current?.querySelector('button')?.focus({ preventScroll: true });
    }
    wasEditing.current = editing;
  }, [editing]);
  return (
    <span ref={holder} className="contents">
      <button type="button" aria-expanded={editing} aria-controls={LABELS_PANEL_ID} onClick={onToggleEditing} className={`${NAMED_ACTION} ${editing ? 'bg-nav-on' : ''}`}>
        <Icon name="build" />
        {t('explorer.names_edit')}
      </button>
    </span>
  );
}

function AskLink({ projectId, table }: Pick<AdminActionsProps, 'projectId' | 'table'>) {
  const admin = useMe().data?.role === 'admin';
  const tree = useWorkspaceTree();
  const builds = admin || buildsSomewhere(tree.data?.projects ?? []);
  const database = tree.data?.databases.find((item) => item.id === projectId);
  if (!builds || database?.kind !== 'mysql' || !database.is_active || !authorable(database)) {
    return null;
  }
  return (
    <Link to={builderPath(projectId, table)} className={`${NAMED_ACTION} hover:no-underline`}>
      <Icon name="plus" />
      {t('explorer.ask_from_table')}
    </Link>
  );
}

/** The table's actions: naming its columns (an admin), and starting a question from it (whoever builds). */
export function TableAdminActions({ projectId, table, editing, onToggleEditing }: AdminActionsProps) {
  const admin = useMe().data?.role === 'admin';
  return (
    <>
      {admin && <NamesButton editing={editing} onToggleEditing={onToggleEditing} />}
      <AskLink projectId={projectId} table={table} />
    </>
  );
}
