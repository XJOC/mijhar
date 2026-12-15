import { useMutation } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';

import type { WorkspaceDatabase } from '../../api/types';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Field, inputClass, RequestError } from '../../components/form';
import { Icon } from '../../components/icons';
import { Skeleton } from '../../components/Skeleton';
import { t, type MessageKey } from '../../i18n';
import { Assistant } from '../assistant/Assistant';
import { folderOf, type FolderPath } from '../workspace/treeModel';
import { previewDraft } from './draftApi';
import { DraftDestinations } from './DraftDestinations';
import { DraftReview } from './DraftReview';
import { selectedDatabase, type DraftSelections } from './draftSources';
import { bindDraft, inspectDraft, MAX_DRAFT_BYTES } from './draftValidation';

interface Destinations {
  folders: FolderPath[];
  databases: WorkspaceDatabase[];
}

type PreviewProps = Destinations & { onClose: (opened: string | null) => void };

function useDraftInput(databases: WorkspaceDatabase[]) {
  const [raw, setRaw] = useState('');
  const [folderId, setFolder] = useState('');
  const [selected, setSelected] = useState<DraftSelections>(() => new Map());
  const [error, setError] = useState<MessageKey>();
  const [reading, setReading] = useState(false);
  const inspected = useMemo(() => raw.trim() === '' ? undefined : inspectDraft(raw), [raw]);
  const draft = inspected !== undefined && !('error' in inspected) ? inspected : undefined;
  const preview = useMutation({ mutationFn: previewDraft, gcTime: 0 });
  const busy = reading || preview.isPending;

  function reset() {
    setError(undefined);
    preview.reset();
  }

  function changeRaw(text: string) {
    reset();
    setRaw(text);
    setFolder('');
    setSelected(new Map());
  }

  function selectDatabase(source: string | null, id: string) {
    setSelected((current) => {
      const next = new Map(current);
      if (id === '') next.delete(source);
      else next.set(source, Number(id));
      return next;
    });
  }

  async function upload(file: File) {
    changeRaw('');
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

  function submit(folder: number) {
    if (draft === undefined) return;
    const result = bindDraft(draft, folder, databases, selected);
    if ('error' in result) setError(result.error);
    else preview.mutate(result.draft);
  }

  const validation = inspected !== undefined && 'error' in inspected ? inspected.error : undefined;
  return { raw, changeRaw, folderId, setFolder, selected, selectDatabase, error: error ?? validation,
    draft, upload, preview, reset, submit, busy };
}

type DraftInput = ReturnType<typeof useDraftInput>;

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
            onChange={(event) => input.changeRaw(event.target.value)}
          />
        )}
      </Field>
    </>
  );
}

export function DraftPreview({ folders, databases, onClose }: PreviewProps) {
  const [assistant, setAssistant] = useState(false);
  const input = useDraftInput(databases);
  if (assistant) return <Assistant back={() => setAssistant(false)} close={() => onClose(null)} />;
  const { preview, busy, draft, reset } = input;
  const folder = folders.map(folderOf).find((item) => String(item.id) === input.folderId);
  const ready = !busy && folder !== undefined && draft !== undefined
    && draft.sources.every((source) => selectedDatabase(source, databases, input.selected) !== undefined);

  if (preview.data !== undefined) {
    return <DraftReview preview={preview.data} onBack={reset} onClose={onClose} />;
  }

  return (
    <Dialog
      title={t('draft.title')}
      busy={busy}
      onClose={() => onClose(null)}
      onSubmit={() => { if (ready) input.submit(folder.id); }}
      actions={
        <>
          <Button disabled={busy} onClick={() => onClose(null)}>{t('action.cancel')}</Button>
          <Button type="submit" variant="primary" disabled={!ready}>
            {busy ? t('draft.checking') : t('draft.preview')}
          </Button>
        </>
      }
    >
      <Button disabled={busy} className="min-h-field" onClick={() => setAssistant(true)}>{t('assistant.entry')}</Button>
      <Source input={input} />
      {draft !== undefined && (
        <div onChangeCapture={reset}>
          <DraftDestinations folders={folders} databases={databases} sources={draft.sources} folderId={input.folderId}
            selected={input.selected} busy={busy} onFolder={input.setFolder} onDatabase={input.selectDatabase} />
        </div>
      )}
      {busy && <Skeleton lines={2} />}
      {input.error !== undefined && <p role="alert" className="text-control text-down">{t(input.error)}</p>}
      <RequestError error={preview.error} />
    </Dialog>
  );
}
