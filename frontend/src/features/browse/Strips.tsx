import { useNavigate } from 'react-router';

import { t } from '../../i18n';
import { useEditing } from './editing';
import { NameForm } from './NameForm';
import { useCreateDashboard, useCreateFolder } from './useBrowseActions';

const STRIP = 'mb-2.5 rounded-md border border-seam bg-panel-2 px-3.5 py-2.5';

/** The row that makes a folder inside `parentId`, or a project when it is null. A new project opens. */
export function NewFolderStrip({ parentId }: { parentId: number | null }) {
  const { edit } = useEditing();
  const navigate = useNavigate();
  const create = useCreateFolder();
  const project = parentId === null;
  return (
    <div className={STRIP}>
      <NameForm
        icon="folder"
        label={t(project ? 'browse.project_name' : 'browse.folder_name')}
        submitLabel={t('browse.create')}
        hint={t(project ? 'browse.new_project_hint' : 'browse.new_folder_hint')}
        pending={create.isPending}
        error={create.error}
        onSubmit={(name) =>
          create.mutate(
            { parentId, name },
            {
              onSuccess: (folder) => {
                edit({ kind: 'none' });
                if (project && folder !== null) {
                  void navigate(`/folders/${String(folder.id)}`);
                }
              },
            },
          )
        }
        onCancel={() => edit({ kind: 'none' })}
      />
    </div>
  );
}

/** The row at the top of a folder that makes a dashboard and opens it empty. */
export function NewDashboardStrip({ folderId }: { folderId: number }) {
  const { edit } = useEditing();
  const navigate = useNavigate();
  const create = useCreateDashboard();
  return (
    <div className={STRIP}>
      <NameForm
        icon="grid"
        label={t('browse.dashboard_name')}
        submitLabel={t('browse.create_open')}
        hint={t('browse.new_dashboard_hint')}
        pending={create.isPending}
        error={create.error}
        onSubmit={(title) =>
          create.mutate(
            { folderId, title },
            {
              onSuccess: (dashboard) => {
                edit({ kind: 'none' });
                if (dashboard !== null) {
                  void navigate(`/dashboards/${String(dashboard.id)}`);
                }
              },
            },
          )
        }
        onCancel={() => edit({ kind: 'none' })}
      />
    </div>
  );
}
