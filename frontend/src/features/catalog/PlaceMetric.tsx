import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import type { Metric, Model, NewPlacement } from '../../api/catalogTypes';
import { ApiError } from '../../api/client';
import { accessKey } from '../../api/session';
import { Button } from '../../components/Button';
import { Field, inputClass } from '../../components/form';
import { Skeleton } from '../../components/Skeleton';
import { showToast } from '../../components/toast';
import { t, type MessageKey } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { useMe } from '../auth/useMe';
import { columnKind } from '../builder/columnKind';
import { fill } from '../dashboards/drill';
import { hasTabs } from '../dashboards/tabs';
import { useWorkspaceTree, WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { metricAction, unitLabel } from './MetricEditor';
import {
  placementBoards, placementFailure, placementPath, placementQuery, preparePlacement, refreshPlacement, scopeFields, submitPlacement, validBranch,
  validTitle,
  type Board, type BoardChoice, type PlaceDraft,
} from './placeDraft';

type Props = {
  metric: Metric;
  model: Model;
  folderId: number;
  onDone: (dashboardId: number) => void;
  onCancel: () => void;
};

const control = inputClass + ' min-h-11! min-w-0';

function Notice({ message, retry, onCancel }: { message: string; retry?: () => void; onCancel: () => void }) {
  return (
    <div className="flex flex-col gap-3 text-body">
      <p role={retry ? 'alert' : 'status'}>{message}</p>
      <div className="flex flex-wrap gap-2">
        {retry && <Button className={metricAction} onClick={retry}>{t('action.retry')}</Button>}
        <Button className={metricAction} onClick={onCancel}>{t('action.cancel')}</Button>
      </div>
    </div>
  );
}

export function PlaceMetric(props: Props) {
  const { metric, model, folderId, onCancel } = props;
  const me = useMe();
  const tree = useWorkspaceTree();
  const retry = () => void tree.refetch();
  if (me.fetchStatus !== 'idle' || me.isPending || tree.isPending || tree.fetchStatus !== 'idle') return <Skeleton />;
  if (me.isError || tree.isError) {
    return <Notice message={t('placementUi.loadError')} retry={me.isError ? () => void me.refetch() : retry} onCancel={onCancel} />;
  }
  const choices = placementBoards(me.data, tree.data, folderId, model, metric);
  if (!choices) return <Notice message={t('placementUi.unavailable')} retry={retry} onCancel={onCancel} />;
  if (!choices.length) return <Notice message={t('placementUi.empty')} onCancel={onCancel} />;
  const identity = accessKey(me.data);
  const key = [identity, folderId, model.id, model.revision, metric.id, metric.revision].join('/');
  return <Picker key={key} {...props} choices={choices} identity={identity} retry={retry} />;
}

type PickerProps = Props & { choices: BoardChoice[]; identity: string; retry: () => void };

function usePlacement(board: Board | null, identity: string, onDone: Props['onDone']) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const sending = useRef(false);
  const save = useAdminMutation(
    (body: NewPlacement) => submitPlacement(client, identity, body), [],
    () => { if (board) refreshPlacement(client, board.id); },
  );
  const busy = save.isPending || save.isSuccess;

  function submit(body: NewPlacement) {
    if (!board || busy || sending.current || body.dashboard_id !== board.id) return;
    sending.current = true;
    save.mutate(body, {
      onSuccess: (result, sent, current) => {
        if (!current?.()) return;
        onDone(board.id);
        void navigate(placementPath(board, sent, result.widget_id));
        void client.refetchQueries({ queryKey: WORKSPACE_TREE_KEY, type: 'active' });
      },
      onError: (error, _body, current) => {
        if (current?.() && error instanceof ApiError && [404, 410].includes(error.status)) {
          showToast({ text: t('placementUi.unavailable') });
        }
      },
      onSettled: () => { sending.current = false; },
    });
  }
  return { save, busy, submit };
}

function Picker({ model, metric, choices, identity, retry, onDone, onCancel }: PickerProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const [id, setId] = useState<number | null>(null);
  const choice = choices.find(item => item.id === id);
  const query = useQuery(placementQuery(choice, identity));
  const loading = choice && (query.isPending || query.fetchStatus !== 'idle');
  const found = choice && query.isSuccess && !loading ? query.data : null;
  const board = found === 'shared' ? null : found;
  const { save, busy, submit } = usePlacement(board, identity, onDone);
  const failure = placementFailure(save.error);

  if (failure && !failure.stay) return <Notice message={t(failure.message)} retry={retry} onCancel={onCancel} />;
  if (choice && !loading && query.isError && !(query.error instanceof ApiError && [401, 403, 404, 410].includes(query.error.status))) {
    return <Notice message={t('placementUi.loadError')} retry={() => void query.refetch()} onCancel={onCancel} />;
  }
  if (id !== null && !loading && !found) {
    return <Notice message={t('placementUi.unavailable')} retry={retry} onCancel={onCancel} />;
  }
  return (
    <section className="flex min-w-0 flex-col gap-4 text-body wrap-anywhere">
      <header className="flex flex-col gap-1">
        <h2 ref={heading} tabIndex={-1} className="text-title font-semibold outline-none">
          {fill(t('question.add_to_board_title'), { name: metric.name })} · {unitLabel(metric.formula.unit)}
        </h2>
        <p className="text-ink-2">{t('placementUi.private')}</p>
      </header>
      <Field label={t('builder.dashboard')}>
        {attrs => (
          <select {...attrs} className={control} disabled={busy} value={id ?? ''}
            onChange={event => { save.reset(); setId(Number(event.target.value) || null); }}>
            <option value="">{t('builder.dashboard_pick')}</option>
            {choices.map(item => <option key={item.id} value={item.id}>{item.id === board?.id ? board.title : item.title} · {item.path}</option>)}
          </select>
        )}
      </Field>
      {loading && <Skeleton />}
      {found === 'shared' && <p role="alert" className="text-down">{t('errors.board_shared')}</p>}
      {board ? <PlaceFields key={board.id} board={board} model={model} metric={metric} onCancel={onCancel}
        busy={busy} failure={failure?.message} submit={submit} /> :
        <Button className={metricAction + ' self-start'} disabled={busy} onClick={onCancel}>{t('action.cancel')}</Button>}
    </section>
  );
}

type FieldsProps = Pick<Props, 'metric' | 'model' | 'onCancel'> & {
  board: Board;
  busy: boolean;
  /** Why the last attempt did not add the card. */
  failure?: MessageKey | undefined;
  submit: (body: NewPlacement) => void;
};

export function PlaceFields({ model, metric, board, busy, failure, submit, onCancel }: FieldsProps) {
  const [draft, setDraft] = useState<PlaceDraft>({
    title: metric.name, tabId: hasTabs(board.tabs) ? board.tabs[0]?.id : undefined, dateKey: '', branchKey: '', branch: '',
  });
  const update = (change: Partial<PlaceDraft>) => setDraft(previous => ({ ...previous, ...change }));
  const body = preparePlacement(board, model, metric, draft);
  return (
    <form className="flex min-w-0 flex-col gap-4" aria-busy={busy}
      onSubmit={event => { event.preventDefault(); if (body && !busy) submit(body); }}>
      <fieldset className="grid min-w-0 gap-4" disabled={busy}>
        <div className="grid min-w-0 items-start gap-4 sm:grid-cols-2">
          {hasTabs(board.tabs) && (
            <Field label={t('tabs.card_tab')}>
              {attrs => (
                <select {...attrs} className={control} value={draft.tabId} onChange={event => update({ tabId: Number(event.target.value) })}>
                  {board.tabs.map(tab => <option key={tab.id} value={tab.id}>{tab.name}</option>)}
                </select>
              )}
            </Field>
          )}
          <Field label={t('placementUi.title')} error={validTitle(draft.title) ? undefined : 'placementUi.invalidTitle'}>
            {attrs => <input {...attrs} className={control} dir="auto" required value={draft.title} onChange={event => update({ title: event.target.value })} />}
          </Field>
        </div>
        <ScopeFields model={model} board={board} draft={draft} update={update} />
      </fieldset>
      {body && <PlaceImpact board={board} model={model} body={body} />}
      {failure && <p role="alert" className="text-down">{t(failure)}</p>}
      <div className="flex flex-wrap items-center gap-3 max-phone:flex-col max-phone:items-stretch">
        <Button className={metricAction} disabled={busy} onClick={onCancel}>{t('action.cancel')}</Button>
        <Button type="submit" variant="primary" className={metricAction} disabled={busy || !body}>
          {busy ? t('form.saving') : t(failure ? 'action.retry' : 'placementUi.submit')}
        </Button>
      </div>
    </form>
  );
}

type ScopeProps = { model: Model; board: Board; draft: PlaceDraft; update: (change: Partial<PlaceDraft>) => void };

function ScopeFields({ model, board, draft, update }: ScopeProps) {
  const dates = scopeFields(model, 'date');
  const branches = scopeFields(model, 'dimension');
  const branch = branches.find(field => field.key === draft.branchKey);
  const number = branch && columnKind(branch.data_type) === 'number';
  const invalid = branch && draft.branch && !validBranch(branch, draft.branch);
  return (
    <div className="grid min-w-0 items-start gap-4 sm:grid-cols-2">
      {board.period && dates.length ? (
        <Field label={t('placementUi.period')}>
          {attrs => (
            <select {...attrs} className={control} value={draft.dateKey} onChange={event => update({ dateKey: event.target.value })}>
              <option value="">{t('period.all_time')}</option>
              {dates.map(field => <option key={field.key} value={field.key}>{fill(t('placementUi.follow'), { field: field.label })}</option>)}
            </select>
          )}
        </Field>
      ) : <p className="self-center text-ink-2">{t('placementUi.noPeriod')}</p>}
      {branches.length > 0 && (
        <div className="grid min-w-0 gap-3">
          <Field label={t('placementUi.branch')}>
            {attrs => (
              <select {...attrs} className={control} value={draft.branchKey}
                onChange={event => update({ branchKey: event.target.value, branch: '' })}>
                <option value="">{t('placementUi.allBranches')}</option>
                {branches.map(field => <option key={field.key} value={field.key}>{fill(t('placementUi.oneBranch'), { field: field.label })}</option>)}
              </select>
            )}
          </Field>
          {branch && (
            <Field label={t('placementUi.value')} error={invalid ? (number ? 'placementUi.invalidNumber' : 'placementUi.invalidValue') : undefined}>
              {attrs => (
                <input {...attrs} required className={control} dir={number ? 'ltr' : 'auto'} inputMode={number ? 'numeric' : 'text'}
                  value={draft.branch} onChange={event => update({ branch: event.target.value })} />
              )}
            </Field>
          )}
        </div>
      )}
    </div>
  );
}

export function PlaceImpact({ board, model, body }: { board: Board; model: Model; body: NewPlacement }) {
  const { bindings } = body;
  const tab = board.tabs.find(item => item.id === body.tab_id);
  const label = (key: string) => model.definition.fields.find(field => field.key === key)?.label ?? '';
  const period = board.period;
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-md bg-panel-2 p-3 text-body wrap-anywhere" role="status" aria-atomic="true">
      <p className="font-semibold"><bdi>{board.title}</bdi>{tab && <> · <bdi>{tab.name}</bdi></>}</p>
      <p>
        {bindings.date_field && period ? <>
          {fill(t('placementUi.follow'), { field: label(bindings.date_field) })} (<bdi>{period.startLabel}</bdi> – <bdi>{period.endLabel}</bdi>)
        </> : t('period.all_time')}
        {' · '}
        {bindings.branch_field ? <><bdi>{label(bindings.branch_field)}</bdi> = <bdi>{bindings.branch_value}</bdi></> : t('placementUi.allBranches')}
      </p>
      {(bindings.date_field || bindings.branch_field) && <p>{t('placementUi.local')}</p>}
      <p className="text-ink-2">{t('placementUi.visibility')}</p>
    </div>
  );
}
