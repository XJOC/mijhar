import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import type { WorkspaceDatabase } from '../../api/types';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Field, inputClass, RequestError } from '../../components/form';
import { Icon } from '../../components/icons';
import { Skeleton } from '../../components/Skeleton';
import { t, type MessageKey } from '../../i18n';
import { folderOf, pathName, type FolderPath } from '../workspace/treeModel';
import { previewDraft } from './draftApi';
import { DraftReview } from './DraftReview';
import { MAX_DRAFT_BYTES, parseDraft } from './draftValidation';

interface Destinations {
  folders: FolderPath[];
  databases: WorkspaceDatabase[];
}

type PreviewProps = Destinations & { onClose: (opened: string | null) => void };

function useDraftInput() {
  const [raw, setRaw] = useState('');
  const [folderId, setFolder] = useState('');
  const [projectId, setProject] = useState('');
  const [error, setError] = useState<MessageKey>();
  const [reading, setReading] = useState(false);
  const preview = useMutation({ mutationFn: previewDraft, gcTime: 0 });
  const busy = reading || preview.isPending;

  function reset() {
    setError(undefined);
    preview.reset();
  }

  async function upload(file: File) {
    setRaw('');
    if (file.size > MAX_DRAFT_BYTES) {
      setError('draft.large');
      return;
    }
    setReading(true);
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (text.trim() === '') setError('draft.json');
      setRaw(text);
    } catch {
      setError('draft.read');
    } finally {
      setReading(false);
    }
  }

  function submit(database: WorkspaceDatabase) {
    const result = parseDraft(raw, Number(folderId), database);
    if ('error' in result) setError(result.error);
    else preview.mutate(result.draft);
  }

  return { raw, setRaw, folderId, setFolder, projectId, setProject, error, upload, preview, reset, submit, busy };
}

type DraftInput = ReturnType<typeof useDraftInput>;

function Destination({ folders, databases, input }: Destinations & { input: DraftInput }) {
  return (
    <>
      <div className="grid gap-2 phone:grid-cols-2">
        <Field label={t('question.folder')}>
          {(props) => (
            <select {...props} value={input.folderId} disabled={input.busy} onChange={(event) => input.setFolder(event.target.value)} className={inputClass}>
              <option value="">{t('draft.pick_folder')}</option>
              {folders.map((path) => <option key={folderOf(path).id} value={folderOf(path).id}>{pathName(path)}</option>)}
            </select>
          )}
        </Field>
        <Field label={t('editor.database')}>
          {(props) => (
            <select {...props} value={input.projectId} disabled={input.busy} onChange={(event) => input.setProject(event.target.value)} className={inputClass}>
              <option value="">{t('draft.pick_database')}</option>
              {databases.map((database) => <option key={database.id} value={database.id}>{database.name} ({database.kind})</option>)}
            </select>
          )}
        </Field>
      </div>
      <p className="text-label-small text-muted">{t('draft.destination')}</p>
    </>
  );
}

function Source({ input }: { input: DraftInput }) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex-1 text-label text-ink-2">{t('draft.input_hint')}</p>
        <input
          hidden
          ref={picker}
          type="file"
          accept=".json,application/json"
          disabled={input.busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file !== undefined) void input.upload(file);
          }}
        />
        <Button onClick={() => picker.current?.click()} disabled={input.busy}>
          <Icon name="upload" />
          {t('draft.file')}
        </Button>
      </div>
      <Field label={t('draft.text')}>
        {(props) => (
          <textarea
            {...props} dir="ltr" rows={7} spellCheck={false} maxLength={MAX_DRAFT_BYTES + 1}
            className={`${inputClass} bg-bg font-mono text-mono-small`}
            value={input.raw} disabled={input.busy}
            onChange={(event) => input.setRaw(event.target.value)}
          />
        )}
      </Field>
    </>
  );
}

export function DraftPreview({ folders, databases, onClose }: PreviewProps) {
  const input = useDraftInput();
  const { preview, busy, reset } = input;
  const database = databases.find((db) => String(db.id) === input.projectId);
  const folder = folders.find((path) => String(folderOf(path).id) === input.folderId);
  const ready = !busy && input.raw.trim() !== '' && folder !== undefined && database !== undefined;

  if (preview.data !== undefined) {
    return <DraftReview preview={preview.data} onBack={reset} onClose={onClose} />;
  }

  return (
    <Dialog
      title={t('draft.title')}
      busy={busy}
      onClose={() => onClose(null)}
      onSubmit={() => { if (ready) input.submit(database); }}
      actions={
        <>
          <Button disabled={busy} onClick={() => onClose(null)}>{t('action.cancel')}</Button>
          <Button type="submit" variant="primary" disabled={!ready}>
            {busy ? t('draft.checking') : t('draft.preview')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2.5" onChangeCapture={reset}>
        <Destination folders={folders} databases={databases} input={input} />
        <Source input={input} />
      </div>
      {busy && <Skeleton lines={2} />}
      {input.error !== undefined && <p role="alert" className="text-control text-down">{t(input.error)}</p>}
      <RequestError error={preview.error} />
    </Dialog>
  );
}
