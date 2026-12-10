// The name and the folder of a new dashboard or folder. Loaded when "جديد" first asks for it.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';

import { Button } from '../../components/Button';
import { inputClass, RequestError } from '../../components/form';
import { t } from '../../i18n';
import { useCreateDashboard, useCreateFolder } from '../browse/useBrowseActions';
import { folderOf, pathName, type FolderPath } from '../workspace/treeModel';
import type { NewChoices } from './newChoices';

export type CreateKind = 'dashboard' | 'folder';

const DIALOG =
  'm-auto w-full max-w-105 rounded-md border border-seam-strong bg-panel p-0 text-ink backdrop:backdrop-brightness-50 max-phone:mt-auto max-phone:mb-0 max-phone:max-w-none max-phone:rounded-t-sheet max-phone:rounded-b-none';

const FIELD = `${inputClass} bg-bg`;

/** The folders to choose from and the one picked at first; none when the new folder is a project. */
function placesOf(kind: CreateKind, choices: NewChoices): { places: FolderPath[]; preset: FolderPath | undefined } {
  if (kind === 'dashboard') {
    return { places: choices.buildable, preset: choices.dashboardFolder };
  }
  return { places: choices.folder?.parents ?? [], preset: choices.folder?.preset };
}

/** The draft and its request; `onDone` gets the address of what was made. */
function useCreating(kind: CreateKind, preset: FolderPath | undefined, onDone: (address: string) => void) {
  const [name, setName] = useState('');
  const [folderId, setFolderId] = useState(preset === undefined ? null : folderOf(preset).id);
  const dashboard = useCreateDashboard();
  const folder = useCreateFolder();
  const request = kind === 'dashboard' ? dashboard : folder;
  const empty = name.trim() === '';

  function submit(event: FormEvent) {
    event.preventDefault();
    if (empty || request.isPending) {
      return;
    }
    const opened = (path: string) => (made: { id: number } | null) => made !== null && onDone(`${path}/${String(made.id)}`);
    if (kind === 'folder') {
      folder.mutate({ parentId: folderId, name: name.trim() }, { onSuccess: opened('/folders') });
    } else if (folderId !== null) {
      dashboard.mutate({ folderId, title: name.trim() }, { onSuccess: opened('/dashboards') });
    }
  }

  return { name, setName, folderId, setFolderId, submit, empty, pending: request.isPending, error: request.error };
}

function title(kind: CreateKind, project: boolean): string {
  if (kind === 'dashboard') {
    return t('browse.new_dashboard');
  }
  return t(project ? 'browse.new_project' : 'browse.new_folder');
}

type Draft = ReturnType<typeof useCreating>;

function FolderSelect({ id, kind, places, draft }: { id: string; kind: CreateKind; places: FolderPath[]; draft: Draft }) {
  return (
    <>
      <label htmlFor={id} className="mt-1.5 text-label text-muted">
        {t(kind === 'dashboard' ? 'create.folder' : 'create.parent')}
      </label>
      <select id={id} value={draft.folderId ?? ''} onChange={(event) => draft.setFolderId(Number(event.target.value))} disabled={draft.pending} className={FIELD}>
        {places.map((path) => (
          <option key={folderOf(path).id} value={folderOf(path).id}>
            {pathName(path)}
          </option>
        ))}
      </select>
    </>
  );
}

interface CreateDialogProps {
  kind: CreateKind;
  choices: NewChoices;
  /** `opened` is the new thing's address, or null when the dialog was dismissed. */
  onClose: (opened: string | null) => void;
}

export function CreateDialog({ kind, choices, onClose }: CreateDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const ids = useId();
  // As they were when it opened: the folder being made must not join the list while it is saved.
  const [{ places, preset }] = useState(() => placesOf(kind, choices));
  const draft = useCreating(kind, preset, onClose);
  // A folder with nowhere to go is the first project.
  const project = kind === 'folder' && places.length === 0;
  const hint = draft.empty ? t('browse.name_empty') : kind === 'folder' && !project ? t('create.folder_last') : '';

  useEffect(() => {
    dialog.current?.showModal();
    input.current?.focus();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${ids}-title`}
      onCancel={(event) => {
        // Escape does nothing while saving: a closed dialog must not report a success nobody saw.
        event.preventDefault();
        if (!draft.pending) {
          onClose(null);
        }
      }}
      className={DIALOG}
    >
      <form onSubmit={draft.submit} noValidate className="flex flex-col gap-1.5 p-4">
        <h2 id={`${ids}-title`} className="mb-2 text-title font-semibold">
          {title(kind, project)}
        </h2>
        <label htmlFor={`${ids}-name`} className="text-label text-muted">
          {t('create.name')}
        </label>
        <input ref={input} id={`${ids}-name`} value={draft.name} onChange={(event) => draft.setName(event.target.value)} readOnly={draft.pending} autoComplete="off" aria-describedby={`${ids}-hint`} className={FIELD} />
        {!project && <FolderSelect id={`${ids}-folder`} kind={kind} places={places} draft={draft} />}
        <span id={`${ids}-hint`} role="status" className="min-h-5 text-label-small text-muted">
          {hint}
        </span>
        <RequestError error={draft.error} />
        {/* On a phone the primary is at the bottom, within the thumb's reach (DESIGN.md, Set-password dialog). */}
        <div className="mt-2 flex justify-end gap-2 max-phone:flex-col max-phone:[&>button]:h-11">
          <Button disabled={draft.pending} onClick={() => onClose(null)}>
            {t('action.cancel')}
          </Button>
          <Button type="submit" variant="primary" disabled={draft.empty || draft.pending}>
            {draft.pending ? t('create.pending') : t('browse.create')}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
