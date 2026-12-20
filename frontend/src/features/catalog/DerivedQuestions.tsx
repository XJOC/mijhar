import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { listDerived, runDerived, saveDerived } from '../../api/catalog';
import type { Model, ModelField, ModelQuestion, NewDerived } from '../../api/catalogTypes';
import { errorMessage } from '../../api/errors';
import { Button } from '../../components/Button';
import { Field } from '../../components/form';
import { Amount } from '../../components/Riyal';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { catalogAccess } from './catalogRoute';
import { conflict, derivedRequest, readStep, resultState, unavailable } from './derived';
import { Calculation, derivedAction, DerivedForm, derivedInput, unitLabel, type StepFields } from './DerivedForm';

type Props = { model: Model; folderId: number };
type Scope = Props & { identity: string; destination: string };

function Unavailable() {
  return <p role="alert">{t('derivedUi.unavailable')}</p>;
}

function Retry({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-body wrap-anywhere">
      <p>{message}</p>
      <Button className={derivedAction} onClick={retry}>{t('action.retry')}</Button>
    </div>
  );
}

function Review({ stale = false }: { stale?: boolean }) {
  const client = useQueryClient();
  return (
    <Retry message={t(stale ? 'derivedUi.stale' : 'derivedUi.broken')}
      retry={() => void client.invalidateQueries({ queryKey: ['catalog', 'home'] })} />
  );
}

function Figure({ value, field }: { value: string; field?: ModelField }) {
  const riyal = field?.meaning === 'money' && field.unit === 'riyal';
  return (
    <div className="flex flex-wrap items-baseline gap-2" role="status">
      <span className="sr-only">{t('derivedUi.result')}</span>
      <bdi dir="ltr" className="min-w-0 font-mono text-figure-kpi font-medium tabular-nums max-phone:text-figure-kpi-phone">
        {riyal ? <Amount><span className="whitespace-normal wrap-anywhere">{value}</span></Amount> : value}
      </bdi>
      {!riyal && <bdi className="text-control text-ink-2">{field ? unitLabel(field) : t('derivedUi.rows')}</bdi>}
    </div>
  );
}

type AnswerProps = {
  question: ModelQuestion;
  fields: StepFields;
  result: ReturnType<typeof resultState>;
  rerun: () => void;
};

export function DerivedAnswer({ question, fields, result, rerun }: AnswerProps) {
  if (result.kind === 'unavailable') return <Unavailable />;
  if (result.kind === 'loading') return <Skeleton lines={2} />;
  if (result.kind === 'broken') return <Retry message={t('derivedUi.broken')} retry={rerun} />;
  if (result.kind === 'error') return <Retry message={t('derivedUi.runError')} retry={rerun} />;
  return (
    <div className="flex flex-col gap-3 rounded-md border border-seam bg-panel p-4 max-phone:p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 text-title-card font-semibold"><bdi>{question.name}</bdi></h3>
        <Button className={derivedAction} onClick={rerun}>{t('derivedUi.rerun')}</Button>
      </div>
      <Calculation fields={fields} value={question.step.filter_value} />
      {result.kind === 'empty'
        ? <p role="status">{t('derivedUi.emptyResult')}</p>
        : <Figure field={fields.field} value={result.value} />}
    </div>
  );
}

interface PickerProps {
  items: ModelQuestion[];
  selected?: ModelQuestion;
  onSelect: (id: number) => void;
}

function Picker({ items, selected, onSelect }: PickerProps) {
  if (!items.length) return <p className="text-ink-2">{t('derivedUi.emptyList')}</p>;
  return (
    <Field label={t('derivedUi.savedQuestions')}>
      {(attrs) => (
        <select {...attrs} className={derivedInput} autoFocus={!!selected} value={selected?.id ?? ''}
          onChange={(e) => onSelect(Number(e.target.value))}>
          <option disabled value="">{t('derivedUi.choose')}</option>
          {items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      )}
    </Field>
  );
}

function listKey({ model, folderId, identity }: Scope) {
  return ['catalog', 'derived', identity, folderId, model.id, model.revision] as const;
}

function useSave(scope: Scope, select: (id: number) => void) {
  const client = useQueryClient();
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  const save = useMutation({
    gcTime: 0,
    retry: false,
    mutationFn: ({ body, signal }: { body: NewDerived; signal: AbortSignal }) =>
      derivedRequest(client, scope.identity, signal, () => saveDerived(body)),
  });
  function submit(body: NewDerived) {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    save.mutate({ body, signal: controller.signal }, {
      onSuccess(item) {
        if (controller.signal.aborted) return;
        client.setQueryData<ModelQuestion[]>(listKey(scope), (items) =>
          items && [...items.filter((old) => old.id !== item.id), item]);
        select(item.id);
      },
      onSettled() { current.current = null; },
    });
  }
  return { submit, pending: save.isPending, error: save.error, reset: save.reset };
}

// Native Tab scrolling may stop with the focus ring clipped at the edge of the scrollport.
export function revealControl(control: Pick<HTMLElement, 'matches' | 'scrollIntoView'>) {
  if (control.matches(':focus-visible')) control.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function Questions({ scope, items }: { scope: Scope; items: ModelQuestion[] }) {
  const client = useQueryClient();
  const [choice, choose] = useState<number | 'new' | null>(null);
  const save = useSave(scope, choose);
  const selected = items.find((item) => item.id === choice);
  const fields = selected && readStep(scope.model, selected.step);
  const queryKey = [...listKey(scope), 'run', selected?.id];
  const run = useQuery({
    queryKey,
    queryFn: selected && fields
      ? ({ signal }) => derivedRequest(client, scope.identity, signal, () => runDerived(selected.id, signal))
      : skipToken,
    gcTime: 0,
    retry: false,
    refetchOnMount: 'always',
  });

  if (unavailable(run.error) || unavailable(save.error)) return <Unavailable />;
  if (conflict(save.error)) return <Review stale />;
  const creating = choice === 'new';
  return (
    <section className="flex min-w-0 flex-col gap-4 text-body wrap-anywhere" onFocus={(event) => revealControl(event.target)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-title font-semibold">{t(creating ? 'derivedUi.new' : 'derivedUi.title')}</h2>
        <Button className={derivedAction} variant={creating ? 'secondary' : 'primary'} disabled={save.pending}
          onClick={() => { save.reset(); choose(creating ? null : 'new'); }}>
          {t(creating ? 'action.cancel' : 'derivedUi.new')}
        </Button>
      </div>
      {creating ? (
        <DerivedForm {...scope} onSave={save.submit} pending={save.pending} error={save.error} />
      ) : (
        <>
          <Picker items={items} selected={selected} onSelect={choose} />
          {selected && (fields
            ? <DerivedAnswer question={selected} fields={fields} result={resultState(run.data, run.error, run.fetchStatus !== 'idle')}
                rerun={() => void client.resetQueries({ queryKey, exact: true })} />
            : <Review />)}
        </>
      )}
    </section>
  );
}

function SavedQuestions(scope: Scope) {
  const { model, folderId, identity } = scope;
  const list = useQuery({
    queryKey: listKey(scope),
    queryFn: ({ client, signal }) => derivedRequest(client, identity, signal, () => listDerived(model.id, folderId, signal)),
    gcTime: 0,
    retry: false,
    refetchOnMount: 'always',
  });

  if (unavailable(list.error)) return <Unavailable />;
  if (list.isPending || list.fetchStatus !== 'idle') return <Skeleton />;
  if (conflict(list.error)) return <Review />;
  if (list.isError) return <Retry message={errorMessage(list.error)} retry={() => void list.refetch()} />;
  if (list.data.some((item) => item.model_id !== model.id || item.folder_id !== folderId)) return <Unavailable />;
  return <Questions scope={scope} items={list.data} />;
}

export function DerivedQuestions({ model, folderId }: Props) {
  const me = useMe();
  const tree = useWorkspaceTree();
  if (!model.active || model.revision < 1 || me.isError || tree.isError) return <Unavailable />;
  if (me.isPending || tree.isPending || me.fetchStatus !== 'idle') return <Skeleton />;
  const access = catalogAccess(me.data, tree.data, { projectId: model.project_id, folderId });
  if (!access) return <Unavailable />;
  const scope = { model, folderId, identity: access.identity, destination: access.folder.name };
  return <SavedQuestions key={JSON.stringify(listKey(scope))} {...scope} />;
}
