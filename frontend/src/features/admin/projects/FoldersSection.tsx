import { useState } from 'react';

import { apiSend } from '../../../api/client';
import type { Folder, NewFolder } from '../../../api/types';
import { Field, Form, RequestError, inputClass } from '../../../components/form';
import { QueryView } from '../../../components/QueryView';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { WORKSPACE_TREE_KEY } from '../../workspace/useWorkspaceTree';
import { AdminSection } from '../AdminPage';
import { adminKeys, useAdminMutation, useFolders } from '../adminQueries';
import { hasErrors, type FieldErrors } from '../validate';
import { FolderRow } from './FolderRow';
import { moveFolder, toNewFolder, validateFolderName, type FolderChange } from './folderInput';

export function FoldersSection({ projectId }: { projectId: number }) {
  const folders = useFolders(projectId);
  const invalidate = [adminKeys.folders(projectId), WORKSPACE_TREE_KEY];
  const reorder = useAdminMutation(
    (changes: FolderChange[]) =>
      Promise.all(changes.map((change) => apiSend<Folder>('PUT', `/admin/folders/${String(change.id)}`, change.body))),
    invalidate,
  );

  return (
    <AdminSection title={t('folders.title')}>
      <QueryView
        query={folders}
        empty={{ when: (data) => data.length === 0, message: t('folders.empty') }}
        loading={<Skeleton lines={3} />}
      >
        {(data) => (
          <ol className="flex flex-col divide-y divide-border">
            {data.map((folder, index) => (
              <FolderRow
                key={folder.id}
                folder={folder}
                invalidate={invalidate}
                moving={reorder.isPending}
                onMove={(step) => reorder.mutate(moveFolder(data, index, step))}
                first={index === 0}
                last={index === data.length - 1}
              />
            ))}
          </ol>
        )}
      </QueryView>
      <RequestError error={reorder.error} />
      {folders.isSuccess && <NewFolderForm projectId={projectId} folders={folders.data} />}
    </AdminSection>
  );
}

function NewFolderForm({ projectId, folders }: { projectId: number; folders: Folder[] }) {
  const [name, setName] = useState('');
  const [errors, setErrors] = useState<FieldErrors<'name'>>({});
  const create = useAdminMutation(
    (body: NewFolder) => apiSend<Folder>('POST', '/admin/folders', body),
    [adminKeys.folders(projectId), WORKSPACE_TREE_KEY],
  );

  function submit() {
    const found = validateFolderName(name);
    setErrors(found);
    if (!hasErrors(found)) {
      create.mutate(toNewFolder(projectId, name, folders), { onSuccess: () => setName('') });
    }
  }

  return (
    <Form onSubmit={submit} submitLabel={t('folders.add')} pending={create.isPending} error={create.error}>
      <Field label={t('folders.name')} error={errors.name}>
        {(props) => (
          <input {...props} value={name} onChange={(event) => setName(event.target.value)} className={inputClass} />
        )}
      </Field>
    </Form>
  );
}
