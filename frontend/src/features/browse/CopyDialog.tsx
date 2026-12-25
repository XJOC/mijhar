// The one dialog that copies a dashboard or a question: its new name and its folder.

import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { useNavigate } from 'react-router';

import { ApiError } from '../../api/client';
import { errorMessage } from '../../api/errors';
import { questionKeys } from '../../api/questions';
import type { Question } from '../../api/types';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Field, inputClass } from '../../components/form';
import { SkeletonBar } from '../../components/Skeleton';
import { showToast } from '../../components/toast';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { useMe } from '../auth/useMe';
import { useWorkspaceTree, WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { folderOf, pathName, type FolderPath } from '../workspace/treeModel';
import { copyDashboard, copyFolders, copyName, copyQuestion } from './copy';

/** The toast after a dashboard's copy says a long sentence, so it stays longer than a short one. */
const NOTE_SECONDS = 10;

interface Failure {
  error: unknown;
  /** The sentence for a 409 here; the general one speaks of a value in use. */
  conflict: string;
}

export function copyFailure({ error, conflict }: Failure): { text: string; retry: boolean } | null {
  if (error === null || error === undefined) return null;
  const changed = error instanceof ApiError && error.status === 409 && error.code === 'conflict';
  return { text: changed ? conflict : errorMessage(error), retry: changed };
}

interface CopyFormProps {
  title: string;
  name: string;
  /** The original's folder, where the picker starts. */
  source: number;
  submitLabel: string;
  pending: boolean;
  failure: Failure;
  onCopy: (folderId: number, name: string) => void;
  onClose: () => void;
}

interface FolderFieldProps {
  folders: FolderPath[];
  value: number | null;
  disabled: boolean;
  onChange: (folderId: number) => void;
}

function FolderField({ folders, value, disabled, onChange }: FolderFieldProps) {
  const tree = useWorkspaceTree();
  if (tree.isPending) {
    return <SkeletonBar className="h-field w-full" />;
  }
  if (tree.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-control text-down">
        {errorMessage(tree.error)}
        <Button onClick={() => void tree.refetch()}>{t('action.retry')}</Button>
      </div>
    );
  }
  if (folders.length === 0) {
    return <p className="text-control text-muted">{t('copy.no_folder')}</p>;
  }
  return (
    <Field label={t('question.folder')}>
      {(binding) => (
        <select {...binding} value={value ?? ''} disabled={disabled} onChange={(event) => onChange(Number(event.target.value))} className={inputClass}>
          {folders.map((path) => (
            <option key={folderOf(path).id} value={folderOf(path).id}>
              {pathName(path)}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

interface NameFieldProps {
  input: RefObject<HTMLInputElement | null>;
  value: string;
  empty: boolean;
  readOnly: boolean;
  onChange: (value: string) => void;
}

function NameField({ input, value, empty, readOnly, onChange }: NameFieldProps) {
  return (
    <Field label={t('copy.name_label')} error={empty ? 'browse.name_empty' : undefined}>
      {(binding) => (
        <input {...binding} ref={input} value={value} readOnly={readOnly} autoComplete="off" onChange={(event) => onChange(event.target.value)} className={inputClass} />
      )}
    </Field>
  );
}

function CopyForm({ title, name: initial, source, submitLabel, pending, failure, onCopy, onClose }: CopyFormProps) {
  const admin = useMe().data?.role === 'admin';
  const projects = useWorkspaceTree().data?.projects ?? [];
  const { folders, preset } = copyFolders(projects, admin, source);
  const [picked, setPicked] = useState<number | null>(null);
  const [name, setName] = useState(initial);
  const [empty, setEmpty] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const folderId = picked ?? preset;
  const failed = copyFailure(failure);
  const errorId = useId();

  // A passive effect runs after the dialog's own layout effect has opened it, so the selection holds.
  useEffect(() => input.current?.select(), []);

  function submit() {
    if (pending || folderId === null) return;
    if (name.trim() === '') {
      setEmpty(true);
      input.current?.focus();
      return;
    }
    onCopy(folderId, name.trim());
  }

  return (
    <Dialog
      title={title}
      busy={pending}
      onClose={onClose}
      onSubmit={submit}
      actions={
        <>
          <Button disabled={pending} onClick={onClose}>
            {t('action.cancel')}
          </Button>
          <Button type="submit" variant="primary" disabled={folderId === null || pending} aria-describedby={failed === null ? undefined : errorId}>
            {pending ? t('copy.busy') : failed?.retry === true ? t('action.retry') : submitLabel}
          </Button>
        </>
      }
    >
      <NameField
        input={input}
        value={name}
        empty={empty}
        readOnly={pending}
        onChange={(next) => {
          setName(next);
          setEmpty(false);
        }}
      />
      <FolderField folders={folders} value={folderId} disabled={pending} onChange={setPicked} />
      {failed !== null && (
        <p id={errorId} role="alert" className="text-control text-down text-pretty">
          {failed.text}
        </p>
      )}
    </Dialog>
  );
}

export interface CopyDashboardProps {
  dashboard: { id: number; title: string; folderId: number };
  onClose: () => void;
}

export function CopyDashboardDialog({ dashboard, onClose }: CopyDashboardProps) {
  const navigate = useNavigate();
  const copy = useAdminMutation(
    ({ folderId, name }: { folderId: number; name: string }) => copyDashboard(dashboard.id, folderId, name),
    [WORKSPACE_TREE_KEY, questionKeys.all],
  );
  return (
    <CopyForm
      title={t('copy.title').replace('{name}', dashboard.title)}
      name={copyName(dashboard.title)}
      source={dashboard.folderId}
      submitLabel={t('browse.copy_dashboard')}
      pending={copy.isPending}
      failure={{ error: copy.error, conflict: t('copy.dashboard_changed') }}
      onCopy={(folderId, name) =>
        copy.mutate(
          { folderId, name },
          {
            onSuccess: (made) => {
              onClose();
              showToast({ text: t('copy.dashboard_done') }, NOTE_SECONDS);
              if (made !== null) void navigate(`/dashboards/${String(made.id)}`);
            },
          },
        )
      }
      onClose={onClose}
    />
  );
}

export interface CopyQuestionProps {
  question: Pick<Question, 'id' | 'title' | 'folder_id'>;
  onClose: () => void;
}

export function CopyQuestionDialog({ question, onClose }: CopyQuestionProps) {
  const navigate = useNavigate();
  const copy = useAdminMutation(
    ({ folderId, name }: { folderId: number; name: string }) => copyQuestion(question.id, folderId, name),
    [WORKSPACE_TREE_KEY, questionKeys.all],
  );
  return (
    <CopyForm
      title={t('copy.title').replace('{name}', question.title)}
      name={copyName(question.title)}
      source={question.folder_id}
      submitLabel={t('question.copy')}
      pending={copy.isPending}
      failure={{ error: copy.error, conflict: t('copy.question_changed') }}
      onCopy={(folderId, name) =>
        copy.mutate(
          { folderId, name },
          {
            onSuccess: (made) => {
              onClose();
              showToast({ text: t('copy.question_done') });
              if (made !== null) void navigate(`/questions/${String(made.id)}`);
            },
          },
        )
      }
      onClose={onClose}
    />
  );
}
