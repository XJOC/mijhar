import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { ApiError } from '../../api/client';
import { canRetry } from '../../api/errors';
import { questionKeys } from '../../api/questions';
import type { Question } from '../../api/types';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { ErrorState } from '../../components/ErrorState';
import { Checkbox, Field, inputClass, RequestError } from '../../components/form';
import { Icon } from '../../components/icons';
import { Skeleton } from '../../components/Skeleton';
import { plural, t, type MessageKey } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { useMe } from '../auth/useMe';
import { formatNumber } from '../dashboards/charts/format';
import { CHART_TYPE_LABEL } from '../editor/chartTypes';
import { useWorkspaceTree, WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { buildableDashboards } from './access';
import { applyEdit, discardEdit, MAX_EDIT_BYTES, parseEdit, previewEdit, type ReviewedEdit } from './editReviewApi';

interface Props {
  question: Question;
  onClose: () => void;
}

function Change({ name, before, after }: { name: MessageKey; before: string; after: string }) {
  if (before === after) return null;
  return (
    <section className="rounded-md border border-seam p-2.5 text-control">
      <h3 className="font-medium">{t(name)}</h3>
      <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
        <dt className="text-label text-muted">{t('edit_review.before')}</dt>
        <dd dir="auto" className="text-ink-2">{before || t('edit_review.empty')}</dd>
        <dt className="text-label text-accent">{t('edit_review.after')}</dt>
        <dd dir="auto" className="font-medium">{after}</dd>
      </dl>
    </section>
  );
}

function Impact({ dashboards, hidden_dashboards: hidden, trashed_dashboards: trashed }: ReviewedEdit['before']) {
  return (
    <section className="rounded-md bg-panel-2 p-2.5 text-label text-ink-2">
      <h3 className="font-medium">{t('edit_review.impact')}</h3>
      <ul>{dashboards.map(({ id, title }) => <li key={id}><bdi>{title}</bdi> · <bdi dir="ltr">#{id}</bdi></li>)}</ul>
      {hidden > 0 && <p>{plural('question.hidden_boards', hidden, formatNumber(hidden))}</p>}
      {trashed > 0 && <p>{plural('question.trashed_boards', trashed, formatNumber(trashed))} {t('edit_review.restore')}</p>}
    </section>
  );
}

export function Changes({ preview }: { preview: ReviewedEdit }) {
  const { before, edit: { draft, question_id, dashboard_id } } = preview;
  const { question, dashboard } = draft;
  return (
    <div className="flex flex-col gap-2 [overflow-wrap:anywhere]">
      <p className="text-control"><bdi>{before.title}</bdi> · <bdi dir="ltr">#{question_id}</bdi></p>
      <Change name="question.name" before={before.title} after={question.title} />
      <Change name="widgets.chart_type" before={t(CHART_TYPE_LABEL[before.chart_type])} after={t(CHART_TYPE_LABEL[question.chart_type])} />
      {(before.title !== question.title || before.chart_type !== question.chart_type) && <Impact {...before} />}
      <p className="text-control"><bdi>{before.dashboard_title}</bdi> · <bdi dir="ltr">#{dashboard_id}</bdi></p>
      <Change name="dashboards.description" before={before.description} after={dashboard.description} />
      {preview.review_id === null && <p role="status">{t('edit_review.unchanged')}</p>}
    </div>
  );
}

interface ReviewProps {
  preview: ReviewedEdit;
  onBack: () => void;
  onClose: () => void;
}

export function Consent({ preview, onBack, onClose }: ReviewProps) {
  const [agreed, setAgreed] = useState(false);
  const save = useAdminMutation(applyEdit, [questionKeys.all, ['dashboards'], WORKSPACE_TREE_KEY]);
  const changed = preview.review_id !== null;
  const stale = save.error instanceof ApiError && save.error.status === 409;
  const needsPreview = stale || !canRetry(save.error);
  const ready = changed && agreed && !save.isPending && !save.isSuccess && !needsPreview;

  function leave(next: () => void) {
    if (save.isPending) return;
    if (!save.isSuccess && preview.review_id !== null) {
      // Closing also drops the browser's only copy. Offline reviews expire on the server.
      void discardEdit(preview.review_id).catch(() => undefined);
    }
    next();
  }

  return (
    <Dialog title={t('edit_review.title')} busy={save.isPending} onClose={() => leave(onClose)}
      onSubmit={() => undefined}
      actions={<>
        <Button onClick={() => leave(onClose)} disabled={save.isPending}>
          {t(changed && !save.isSuccess ? 'edit_review.discard' : 'action.close')}
        </Button>
        {!save.isSuccess && <Button disabled={save.isPending} onClick={() => leave(onBack)}>{t('draft.back')}</Button>}
        {changed && !save.isSuccess && !needsPreview && (
          <Button variant="primary" disabled={!ready}
            onClick={(event) => { if (ready && event.isTrusted) save.mutate(preview); }}>
            {t(save.isPending ? 'form.saving' : 'edit_review.approve')}
          </Button>
        )}
      </>}>
      {save.isSuccess ? <p role="status">{t('edit_review.saved')}</p> : <>
        <Changes preview={preview} />
        {changed && !needsPreview && (
          <Checkbox label={t('edit_review.agree')} checked={agreed} onChange={setAgreed} disabled={save.isPending} />
        )}
        {save.isPending && <Skeleton lines={2} />}
        {stale ? <p role="alert" className="text-control text-down">{t('edit_review.conflict')}</p> : <RequestError error={save.error} />}
      </>}
    </Dialog>
  );
}

function useProposal() {
  const [raw, setRaw] = useState('');
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<MessageKey>();
  const preview = useMutation({ mutationFn: previewEdit, gcTime: 0 });

  function change(text: string) {
    preview.reset();
    setError(undefined);
    setRaw(text);
  }

  async function open(file: File) {
    change('');
    if (file.size > MAX_EDIT_BYTES) {
      setError('edit_review.large');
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

  function submit(question_id: number, dashboard_id: number) {
    const result = parseEdit(raw);
    if ('error' in result) setError(result.error);
    else preview.mutate({ question_id, dashboard_id, draft: result.draft });
  }

  return { raw, change, open, submit, error, preview, busy: reading || preview.isPending };
}

function Source({ input }: { input: ReturnType<typeof useProposal> }) {
  const fileInput = useRef<HTMLInputElement>(null);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 text-label text-ink-2">{t('edit_review.hint')}</p>
        <input ref={fileInput} hidden type="file" accept=".json,application/json" disabled={input.busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file !== undefined) void input.open(file);
          }} />
        <Button disabled={input.busy} onClick={() => fileInput.current?.click()}>
          <Icon name="upload" />
          {t('draft.file')}
        </Button>
      </div>
      <Field label={t('draft.text')} error={input.error}>
        {(attrs) => <textarea {...attrs} dir="ltr" rows={6} spellCheck={false} maxLength={MAX_EDIT_BYTES + 1}
          className={`${inputClass} bg-bg font-mono text-mono-small`} disabled={input.busy}
          value={input.raw} onChange={(event) => input.change(event.target.value)} />}
      </Field>
    </>
  );
}

export function EditReview({ question, onClose }: Props) {
  const admin = useMe().data?.role === 'admin';
  const tree = useWorkspaceTree();
  const [selected, setSelected] = useState('');
  const input = useProposal();
  const { busy, preview } = input;
  const linked = new Set(question.dashboards.map(({ id }) => id));
  const boards = buildableDashboards(tree.data?.projects ?? [], admin).filter(({ dashboard }) => linked.has(dashboard.id));
  const chosen = boards.find(({ dashboard }) => String(dashboard.id) === selected);
  const ready = !busy && chosen !== undefined && input.raw.trim() !== '';
  if (preview.data !== undefined) {
    return <Consent preview={preview.data} onBack={preview.reset} onClose={onClose} />;
  }

  return (
    <Dialog title={t('edit_review.title')} busy={busy} onClose={onClose}
      onSubmit={() => { if (ready) input.submit(question.id, chosen.dashboard.id); }}
      actions={<>
        <Button disabled={busy} onClick={onClose}>{t('action.cancel')}</Button>
        <Button type="submit" variant="primary" disabled={!ready}>{t(busy ? 'draft.checking' : 'draft.preview')}</Button>
      </>}>
      <p className="text-control font-medium [overflow-wrap:anywhere]"><bdi>{question.title}</bdi> · <bdi dir="ltr">#{question.id}</bdi></p>
      {tree.isPending && <Skeleton lines={2} />}
      {tree.isError && <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />}
      {tree.isSuccess && boards.length === 0 && <p>{t('edit_review.unavailable')}</p>}
      {boards.length > 0 && <>
        <Field label={t('question.board_list')}>
          {(attrs) => (
            <select {...attrs} value={selected} className={inputClass} disabled={busy}
              onChange={(event) => { setSelected(event.target.value); preview.reset(); }}>
              <option value="">{t('alert.choose_dashboard')}</option>
              {boards.map(({ dashboard }) => (
                <option key={dashboard.id} value={dashboard.id}>{`\u2068${dashboard.title}\u2069 · \u2066#${String(dashboard.id)}\u2069`}</option>
              ))}
            </select>
          )}
        </Field>
        <Source input={input} />
      </>}
      {busy && <Skeleton lines={2} />}
      {preview.error instanceof ApiError && preview.error.status === 422
        ? <p role="alert" className="text-control text-down">{t('edit_review.invalid')}</p>
        : <RequestError error={preview.error} />}
    </Dialog>
  );
}
