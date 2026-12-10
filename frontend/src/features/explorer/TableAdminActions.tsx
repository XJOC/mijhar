import { useEffect, useRef } from 'react';
import { Link } from 'react-router';

import { Button, buttonClass } from '../../components/Button';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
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
      <Button aria-expanded={editing} aria-controls={LABELS_PANEL_ID} onClick={onToggleEditing} className={editing ? 'bg-panel-2' : ''}>
        {t('explorer.names_edit')}
      </Button>
    </span>
  );
}

/**
 * Starting a question from this table, for whoever builds somewhere; they browse this database, being on its page.
 * Only MySQL and MariaDB have a builder; until the database is known, no link rather than a wrong one.
 */
function AskLink({ projectId, table }: Pick<AdminActionsProps, 'projectId' | 'table'>) {
  const admin = useMe().data?.role === 'admin';
  const tree = useWorkspaceTree();
  const builds = admin || buildsSomewhere(tree.data?.projects ?? []);
  if (!builds || tree.data?.databases.find((database) => database.id === projectId)?.kind !== 'mysql') {
    return null;
  }
  return (
    <Link to={builderPath(projectId, table)} className={`${buttonClass()} no-underline hover:no-underline`}>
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
