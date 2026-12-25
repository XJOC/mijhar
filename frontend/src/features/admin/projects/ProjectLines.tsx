import { Link, useNavigate } from 'react-router';

import { apiSend } from '../../../api/client';
import type { Project } from '../../../api/types';
import { Button, WAITING } from '../../../components/Button';
import { ConfirmAction } from '../../../components/ConfirmAction';
import { RequestError } from '../../../components/form';
import { t } from '../../../i18n';
import { WORKSPACE_TREE_KEY } from '../../workspace/useWorkspaceTree';
import { adminKeys, useAdminMutation } from '../adminQueries';
import { SettingLine } from '../SettingLine';
import { keptFields } from './projectInput';

const EFFECT = 'basis-full text-label text-muted text-pretty';

function StateLine({ project }: { project: Project }) {
  // Disabling a database changes the sidebar.
  const turn = useAdminMutation(
    (is_active: boolean) => apiSend<Project>('PUT', `/admin/projects/${String(project.id)}`, { ...keptFields(project), is_active }),
    [adminKeys.projects, WORKSPACE_TREE_KEY],
  );
  return (
    <SettingLine label={t('projects.state')}>
      <span role="status">{t(project.is_active ? 'projects.active' : 'projects.inactive')}</span>
      {/* One button for both ways, so the focus is still on it once the state has changed. */}
      <Button
        variant={project.is_active ? 'danger' : 'secondary'} aria-disabled={turn.isPending} className={WAITING}
        onClick={() => !turn.isPending && turn.mutate(!project.is_active)}
      >
        {t(project.is_active ? 'projects.disable' : 'projects.enable')}
      </Button>
      <RequestError error={turn.error} />
      <p className={EFFECT}>{t('projects.disable_effect')}</p>
    </SettingLine>
  );
}

function DeleteLine({ project }: { project: Project }) {
  const navigate = useNavigate();
  // Deleting a database also takes it out of the roles that use it.
  const remove = useAdminMutation(
    () => apiSend<never>('DELETE', `/admin/projects/${String(project.id)}`),
    [adminKeys.projects, adminKeys.roles, WORKSPACE_TREE_KEY],
    () => void navigate('/settings/databases'),
  );
  return (
    <SettingLine label={t('action.delete')}>
      <ConfirmAction
        label={t('projects.delete')}
        question={t('projects.delete_question')}
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate(undefined)}
      />
      <p className={EFFECT}>{t('projects.delete_hint')}</p>
    </SettingLine>
  );
}

/** What is set about a database beside its connection, each saved the moment it is pressed. */
export function ProjectLines({ project }: { project: Project }) {
  return (
    <dl className="rounded-sheet bg-panel px-5 py-1.5 wrap-anywhere max-phone:px-4 max-phone:[&_button]:h-auto max-phone:[&_button]:min-h-11 max-phone:[&_button]:whitespace-normal">
      {project.kind === 'mysql' && (
        <SettingLine label={t('fieldNav.title')}>
          <span>{t('projects.fields_hint')}</span>
          <Link to={`/settings/databases/${String(project.id)}/fields`} className="inline-flex min-h-control items-center font-medium text-accent-text hover:underline">
            {t('projects.open_fields')}
          </Link>
        </SettingLine>
      )}
      <StateLine project={project} />
      <DeleteLine project={project} />
    </dl>
  );
}
