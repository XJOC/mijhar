import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { listDerived, runDerived, saveDerived } from '../../api/catalog';
import type { Model, ModelField, ModelQuestion, NewDerived } from '../../api/catalogTypes';
import { errorMessage } from '../../api/errors';
import { Button, IconButton } from '../../components/Button';
import { Icon } from '../../components/icons';
import { Amount } from '../../components/Amount';
import { Skeleton, SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { LINE_ACTION } from '../dashboards/cardTools';
import { useGridShape } from '../workspace/data/grids';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { Part } from './catalogParts';
import { catalogAccess } from './catalogRoute';
import { conflict, derivedRequest, readStep, resultState, unavailable } from './derived';
import { Calculation, derivedAction, DerivedForm, unitLabel, type StepFields } from './DerivedForm';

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
      <bdi dir="ltr" className="min-w-0 font-figure text-figure-kpi font-bold max-phone:text-figure-kpi-phone">
        {riyal ? <Amount><span className="whitespace-normal wrap-anywhere">{value}</span></Amount> : value}
      </bdi>
      {!riyal && <bdi className="text-control text-ink-2">{field ? unitLabel(field) : t('derivedUi.rows')}</bdi>}
    </div>
  );
}

// The foot is as tall as a figure before there is one, so a press moves nothing around it.
const CARD = 'flex h-full min-w-0 flex-col gap-0.5 rounded-[inherit] p-4.5';
const FOOT = 'mt-auto flex min-h-14 flex-wrap items-end';

type AnswerProps = {
  question: ModelQuestion;
  fields: StepFields;
  result: ReturnType<typeof resultState>;
  rerun: () => void;
};

function answerBody({ fields, result, rerun }: AnswerProps) {
  switch (result.kind) {
    case 'loading':
      return <div role="status" aria-label={t('state.loading')} aria-busy="true" className="w-full"><SkeletonBar className="h-10 w-1/2" /></div>;
    case 'value': return <Figure field={fields.field} value={result.value} />;
    case 'empty': return <p role="status" className="pt-2 text-control">{t('derivedUi.emptyResult')}</p>;
    default: return <Retry message={t(result.kind === 'broken' ? 'derivedUi.broken' : 'derivedUi.runError')} retry={rerun} />;
  }
}

/** A question's card while it is open: the brand's colour marks its number, and nothing before there is one. */
export function DerivedAnswer(props: AnswerProps) {
  const { question, fields, result, rerun } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  // The button that opened it is gone, and so is the form that saved it.
  useEffect(() => { heading.current?.focus(); }, []);
  if (result.kind === 'unavailable') return <Unavailable />;
  return (
    <div className={`${CARD} ${result.kind === 'value' ? 'on-field bg-field' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <h3 ref={heading} tabIndex={-1} className="min-w-0 text-title-card font-semibold outline-none"><bdi>{question.name}</bdi></h3>
        {(result.kind === 'value' || result.kind === 'empty') && (
          <IconButton label={t('derivedUi.rerun')} size="card" className="-me-1.5 max-phone:size-11" onClick={rerun}><Icon name="refresh" size={16} /></IconButton>
        )}
      </div>
      <Calculation fields={fields} value={question.step.filter_value} />
      <div className={FOOT}>{answerBody(props)}</div>
    </div>
  );
}

/** A saved question before it is asked: what it works out, and one press anywhere on it for the number. */
function Asked({ question, fields, open }: { question: ModelQuestion; fields: StepFields | null; open: () => void }) {
  return (
    <div className={CARD}>
      <h3 className="text-title-card font-semibold"><bdi>{question.name}</bdi></h3>
      {fields && <Calculation fields={fields} value={question.step.filter_value} />}
      <div className={FOOT}>
        <button type="button" aria-label={`${t('derivedUi.show')} · ${question.name}`} onClick={open}
          className={`${LINE_ACTION} -ms-2.75 -mb-1.5 after:absolute after:inset-0 after:rounded-[inherit] after:content-['']`}>
          <Icon name="play" size={16} />
          {t('derivedUi.show')}
        </button>
      </div>
    </div>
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

/** The run of the question that is open, asked for each time one opens. */
function useOpened(scope: Scope, question: ModelQuestion | undefined) {
  const client = useQueryClient();
  const fields = question && readStep(scope.model, question.step);
  const queryKey = [...listKey(scope), 'run', question?.id];
  const run = useQuery({
    queryKey,
    queryFn: question && fields
      ? ({ signal }) => derivedRequest(client, scope.identity, signal, () => runDerived(question.id, signal))
      : skipToken,
    gcTime: 0,
    retry: false,
    refetchOnMount: 'always',
  });
  return {
    question,
    fields,
    lost: unavailable(run.error),
    result: resultState(run.data, run.error, run.fetchStatus !== 'idle'),
    rerun: () => void client.resetQueries({ queryKey, exact: true }),
  };
}

/** Its fields are not all in the model any more, so there is nothing to run. */
function Broken({ question }: { question: ModelQuestion }) {
  return (
    <div className={`${CARD} gap-3`}>
      <h3 className="text-title-card font-semibold"><bdi>{question.name}</bdi></h3>
      <Review />
    </div>
  );
}

interface CardsProps {
  model: Model;
  items: ModelQuestion[];
  opened: ReturnType<typeof useOpened>;
  open: (id: number) => void;
}

/** The saved questions, each a card that holds its own number once it is opened. */
function Cards({ model, items, opened, open }: CardsProps) {
  const { grid, cell, still } = useGridShape();
  const { question, fields, result, rerun } = opened;
  if (!items.length) return <Part><p className="text-ink-2">{t('derivedUi.emptyList')}</p></Part>;
  return (
    <>
      <h2 className="mb-2.5 text-title font-semibold">{t('derivedUi.savedQuestions')}</h2>
      <ul className={`${grid} grid-cols-2 max-phone:grid-cols-1`}>
        {items.map((item) => (
          <li key={item.id} className={`min-w-0 ${item === question ? still : cell}`}>
            {item !== question
              ? <Asked question={item} fields={readStep(model, item.step)} open={() => open(item.id)} />
              : fields ? <DerivedAnswer question={item} fields={fields} result={result} rerun={rerun} /> : <Broken question={item} />}
          </li>
        ))}
      </ul>
    </>
  );
}

function Questions({ scope, items }: { scope: Scope; items: ModelQuestion[] }) {
  const [choice, choose] = useState<number | 'new' | null>(null);
  const save = useSave(scope, choose);
  const opened = useOpened(scope, items.find((item) => item.id === choice));
  if (opened.lost || unavailable(save.error)) return <Unavailable />;
  if (conflict(save.error)) return <Review stale />;
  const creating = choice === 'new';
  return (
    // No box of its own: the button ends the line of the page's tabs, and the rest takes the lines under it.
    <section className="contents" onFocus={(event) => revealControl(event.target)}>
      <Button className={`${derivedAction} ms-auto max-phone:w-full`} variant={creating ? 'secondary' : 'primary'} disabled={save.pending}
        onClick={() => { save.reset(); choose(creating ? null : 'new'); }}>
        {!creating && <Icon name="plus" />}
        {t(creating ? 'action.cancel' : 'derivedUi.new')}
      </Button>
      <div className="basis-full">
        {creating ? (
          <Part>
            <h2 className="mb-3 text-title font-semibold">{t('derivedUi.new')}</h2>
            <DerivedForm {...scope} onSave={save.submit} pending={save.pending} error={save.error} />
          </Part>
        ) : <Cards model={scope.model} items={items} opened={opened} open={choose} />}
      </div>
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
