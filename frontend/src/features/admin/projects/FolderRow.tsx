import { useState } from 'react';
import type { QueryKey } from '@tanstack/react-query';

import { apiSend } from '../../../api/client';
import type { Folder, FolderUpdate } from '../../../api/types';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { ConfirmAction } from '../../../components/ConfirmAction';
import { Field, Form, inputClass } from '../../../components/form';
import { t } from '../../../i18n';
import { adminKeys, useAdminMutation } from '../adminQueries';
import { hasErrors, type FieldErrors } from '../validate';
import { validateFolderName } from './folderInput';

interface FolderRowProps {
  folder: Folder;
  /** The lists this folder appears in: its project's folders and the sidebar. */
  invalidate: readonly QueryKey[];
  first: boolean;
  last: boolean;
  moving: boolean;
  onMove: (step: -1 | 1) => void;
}

export function FolderRow({ folder, invalidate, first, last, moving, onMove }: FolderRowProps) {
  const [editing, setEditing] = useState(false);
  const path = `/admin/folders/${String(folder.id)}`;
  // Deleting a folder also deletes every user's permission on it.
  const remove = useAdminMutation(() => apiSend<never>('DELETE', path), [...invalidate, adminKeys.allPermissions]);

  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex-1 font-medium">{folder.name}</span>
        <Button aria-label={t('folders.move_up')} title={t('folders.move_up')} disabled={first || moving} onClick={() => onMove(-1)}>
          <Icon name="arrowUp" />
        </Button>
        <Button aria-label={t('folders.move_down')} title={t('folders.move_down')} disabled={last || moving} onClick={() => onMove(1)}>
          <Icon name="arrowDown" />
        </Button>
        <Button onClick={() => setEditing(!editing)}>{t(editing ? 'action.cancel' : 'action.edit')}</Button>
        <ConfirmAction
          label={t('action.delete')}
          question={t('folders.delete_question')}
          pending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate(undefined)}
        />
      </div>
      {editing && <RenameFolder folder={folder} invalidate={invalidate} onDone={() => setEditing(false)} />}
    </li>
  );
}

interface RenameFolderProps {
  folder: Folder;
  invalidate: readonly QueryKey[];
  onDone: () => void;
}

function RenameFolder({ folder, invalidate, onDone }: RenameFolderProps) {
  const [name, setName] = useState(folder.name);
  const [errors, setErrors] = useState<FieldErrors<'name'>>({});
  const update = useAdminMutation(
    (body: FolderUpdate) => apiSend<Folder>('PUT', `/admin/folders/${String(folder.id)}`, body),
    invalidate,
  );

  function submit() {
    const found = validateFolderName(name);
    setErrors(found);
    if (!hasErrors(found)) {
      update.mutate({ name: name.trim(), sort_order: folder.sort_order }, { onSuccess: onDone });
    }
  }

  return (
    <Form onSubmit={submit} submitLabel={t('action.save')} pending={update.isPending} error={update.error}>
      <Field label={t('folders.name')} error={errors.name}>
        {(props) => <input {...props} value={name} onChange={(event) => setName(event.target.value)} className={inputClass} />}
      </Field>
    </Form>
  );
}
