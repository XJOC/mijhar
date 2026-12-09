import { Link } from 'react-router';

import { Button, buttonClass } from '../../components/Button';
import { t } from '../../i18n';
import { useProjects } from '../admin/adminQueries';
import { useMe } from '../auth/useMe';
import { builderPath } from './builderLink';
import { LABELS_PANEL_ID } from './LazyLabelsPanel';

interface AdminActionsProps {
  projectId: number;
  table: string;
  editing: boolean;
  onToggleEditing: () => void;
}

function AdminControls({ projectId, table, editing, onToggleEditing }: AdminActionsProps) {
  const projects = useProjects();
  // Only a MySQL project has a builder; until the project is known, no link rather than a wrong one.
  const hasBuilder = projects.data?.find((project) => project.id === projectId)?.kind === 'mysql';
  return (
    <>
      <Button aria-expanded={editing} aria-controls={LABELS_PANEL_ID} onClick={onToggleEditing}>
        {t('explorer.names_edit')}
      </Button>
      {hasBuilder && (
        <Link to={builderPath(projectId, table)} className={`${buttonClass()} no-underline hover:no-underline`}>
          {t('explorer.ask_from_table')}
        </Link>
      )}
    </>
  );
}

/** Buttons for whoever may edit: naming the table's columns, and starting a question from it. */
export function TableAdminActions(props: AdminActionsProps) {
  const me = useMe();
  if (me.data?.role !== 'admin') {
    return null;
  }
  return <AdminControls {...props} />;
}
