import type { WorkspaceFolder } from '../../api/types';
import { t } from '../../i18n';
import { useEditing } from './editing';
import { NameForm } from './NameForm';
import { useRenameFolder } from './useBrowseActions';

/** The folder's heading as a field, on its section and on its own page. */
export function RenameFolder({ folder }: { folder: WorkspaceFolder }) {
  const { edit } = useEditing();
  const rename = useRenameFolder();
  return (
    <div className="mb-2 min-h-control">
      <NameForm
        initial={folder.name}
        icon="folder"
        label={t('browse.folder_name')}
        submitLabel={t('action.save')}
        hint={t('browse.rename_hint')}
        pending={rename.isPending}
        error={rename.error}
        fill
        onSubmit={(name) => rename.mutate({ id: folder.id, name }, { onSuccess: () => edit({ kind: 'none' }) })}
        onCancel={() => edit({ kind: 'none' })}
      />
    </div>
  );
}
