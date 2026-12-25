import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useLayoutEffect, useRef, useState } from 'react';

import { stopModel } from '../../api/catalog';
import type { FieldDraft, Model, ModelDraft } from '../../api/catalogTypes';
import { ApiError } from '../../api/client';
import { errorMessage } from '../../api/errors';
import { accessDenied, currentAccessKey, handleDirectAccessError } from '../../api/session';
import { currencyName } from '../../components/currency';
import { Button } from '../../components/Button';
import { CellText, numericColumns } from '../../components/DataTable';
import { Dialog } from '../../components/Dialog';
import { EmptyState } from '../../components/EmptyState';
import { Skeleton } from '../../components/Skeleton';
import { bodyCellClass, bodyRowClass, headCellClass, tableFrameClass } from '../../components/tableStyles';
import { t, type MessageKey } from '../../i18n';
import { isIdColumn } from '../dashboards/charts/format';
import { Part, Rows } from './catalogParts';
import { reviewFields, reviewModel, type Columns, type Proposal } from './modelDraft';

export const modelAction =
  'h-auto! min-h-11 min-w-11 max-w-full scroll-my-2 py-1.5 text-center whitespace-normal! wrap-anywhere max-phone:w-full';
export const modelActions = 'flex min-w-0 flex-wrap items-center gap-2';

type Phase =
  | { kind: 'reading' | 'saving' | 'finished' | 'unavailable' }
  | { kind: 'failed'; error: unknown; draft?: ModelDraft }
  | { kind: 'ready'; proposal: Proposal };

export function rejectModelAccess(client: QueryClient, identity: string, error: unknown) {
  if (currentAccessKey(client) !== identity || accessDenied()) return false;
  if (!(error instanceof ApiError) || ![401, 403, 404].includes(error.status)) return false;
  handleDirectAccessError(client, identity, error);
  // Direct requests bypass the query observer covering the source title.
  client.setQueriesData({ queryKey: ['catalog', 'home', identity], type: 'active' }, () => null);
  return true;
}

function useRequest(onDone: (model: Model | null) => void) {
  const client = useQueryClient();
  const request = useRef<AbortController | null>(null);
  const [phase, setPhase] = useState<Phase | null>(null);

  useLayoutEffect(() => () => {
    request.current?.abort();
    request.current = null;
    // AuthGuard can hide this tree during an access check and reuse it later.
    setPhase(current => {
      if (current?.kind === 'saving') return { kind: 'failed', error: new ApiError(409, null) };
      if (current?.kind === 'ready' || current?.kind === 'reading') return null;
      return current;
    });
  }, []);

  function back() {
    request.current?.abort();
    setPhase(null);
  }

  async function run(draft?: ModelDraft, save?: () => Promise<Model | null> | undefined) {
    const identity = currentAccessKey(client);
    if (!identity || accessDenied()) return setPhase({ kind: 'unavailable' });
    if (!save) request.current?.abort();
    const controller = save && request.current && !request.current.signal.aborted ? request.current : new AbortController();
    request.current = controller;
    const current = () => !controller.signal.aborted && !accessDenied() && identity === currentAccessKey(client);
    setPhase({ kind: save ? 'saving' : 'reading' });
    try {
      if (save) {
        const result = await save();
        if (!current() || result === undefined) return;
        setPhase({ kind: 'finished' });
        onDone(result);
      } else if (draft) {
        const proposal = await reviewModel(draft, controller.signal, error => {
          if (request.current === controller && rejectModelAccess(client, identity, error)) {
            setPhase({ kind: 'unavailable' });
          }
        });
        if (current() && proposal) setPhase({ kind: 'ready', proposal });
        else controller.abort();
      }
    } catch (error) {
      if (!current()) return;
      controller.abort();
      request.current = null;
      if (rejectModelAccess(client, identity, error)) {
        setPhase({ kind: 'unavailable' });
      } else {
        setPhase({ kind: 'failed', error, draft });
      }
    }
  }
  return { phase, back, run };
}

export function useModelDecision(model: Model | null, columns: Columns, onDone: (model: Model | null) => void, cancel: () => void) {
  const client = useQueryClient();
  const { phase, back, run } = useRequest(onDone);
  function preview(draft: ModelDraft) {
    void run(draft);
  }
  function stop() {
    if (model?.active) void run(undefined, async () => {
      await stopModel({ id: model.id, revision: model.revision });
      return null;
    });
  }
  let panel = null;
  if (phase?.kind === 'ready') {
    const { proposal } = phase;
    panel = <ModelReview model={model} columns={columns} proposal={proposal} back={back}
      approve={() => void run(proposal.draft, proposal.approve)} />;
  } else if (phase?.kind === 'unavailable') {
    panel = <div role="alert" className="flex flex-col items-start gap-3">
      <p>{t('state.not_found')}</p>
      <Button className={modelAction} onClick={cancel}>{t('action.cancel')}</Button>
    </div>;
  } else if (phase?.kind === 'failed') {
    const { error, draft } = phase;
    const status = error instanceof ApiError ? error.status : 0;
    const reload = () => void client.invalidateQueries({ queryKey: ['catalog', 'home'] });
    panel = (
      <div className="flex flex-col gap-3" role="alert" tabIndex={-1} ref={el => { el?.focus(); }}>
        <p>{status === 409 ? t('modelsUi.stale') : status === 422 ? t('modelsUi.rejected') : errorMessage(error)}</p>
        <div className={modelActions}>
          <Button className={modelAction} onClick={back}>{t('modelsUi.back')}</Button>
          {draft && status !== 422 && <Button className={modelAction} onClick={() => preview(draft)}>
            {t(status === 409 ? 'modelsUi.retryReview' : 'action.retry')}
          </Button>}
          {(!draft || status === 409) && <Button className={modelAction} onClick={reload}>{t('modelsUi.reload')}</Button>}
        </div>
      </div>
    );
  } else if (phase) {
    panel = <div className="flex flex-col items-start gap-3">
      <p role="status">{t(phase.kind === 'reading' ? 'state.loading' : 'form.saving')}</p>
      <div className="w-full"><Skeleton lines={4} /></div>
      {phase.kind === 'reading' && <Button className={modelAction} onClick={back}>{t('action.cancel')}</Button>}
    </div>;
  }
  return { panel, preview, stop, clear: phase?.kind === 'unavailable' || phase?.kind === 'finished' };
}

type ReviewProps = {
  model: Model | null; columns: Columns; proposal: Proposal; back: () => void; approve: () => void;
};

export function ModelReview({ model, columns, proposal, back, approve }: ReviewProps) {
  const { draft, affected } = proposal;
  const changes = reviewFields(draft, model, columns);
  const rebound = changes.some(change => change.rebound);
  const showAll = !changes.length && (affected.length > 0 || !model?.active);
  const fields = showAll ? reviewFields(draft, null, columns) : changes;
  const [sample, setSample] = useState<'closed' | 'open' | 'seen'>('closed');
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }, []);
  const label = rebound ? 'modelsUi.approveBinding' : model?.active ? 'modelsUi.approve' : 'modelsUi.publish';
  return (
    <section className="flex min-w-0 flex-col gap-5 text-body wrap-anywhere">
      <Part className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* The margin keeps the card's top edge, and on a phone the bar over it, clear of the name. */}
          <h2 className="scroll-mt-10 text-title font-semibold outline-none max-phone:scroll-mt-20" tabIndex={-1} ref={heading}>{t('modelsUi.review')}</h2>
          <Button className={modelAction} onClick={() => setSample('open')} aria-haspopup="dialog">
            {t('modelsUi.sample')}
          </Button>
        </div>
        <Definition draft={draft} model={model} />
      </Part>
      {fields.length > 0 && (
        <section>
          <h3 className="mb-2.5 text-title font-semibold">{t(model && !showAll ? 'modelsUi.changes' : 'modelsUi.fields')}</h3>
          <Rows>
            {fields.map(({ previous, next, type }) => (
              <div key={next.column} className={`grid min-w-0 gap-3 py-3.5! ${previous ? '@xl:grid-cols-2' : ''}`}>
                {previous && <FieldSummary field={previous} type={previous.data_type} title="modelsUi.before" />}
                <FieldSummary field={next} type={type} title={previous ? 'modelsUi.after' : undefined} />
              </div>
            ))}
          </Rows>
        </section>
      )}
      <Part className="flex flex-col gap-3">
        {model && <Impact names={affected} />}
        <p>{t('modelsUi.audience')}</p>
        {rebound && <p className="font-medium">{t('modelsUi.verify')}</p>}
        {sample !== 'open' && !proposal.sample.rows.length && (
          <p role="status" className="text-ink-2">{t('modelsUi.noRows')}</p>
        )}
        <div className={modelActions}>
          <Button className={modelAction} onClick={back}>{t('modelsUi.back')}</Button>
          <Button className={modelAction} variant="primary" disabled={rebound && sample !== 'seen'} onClick={approve}>
            {t(label)}
          </Button>
        </div>
      </Part>
      {sample === 'open' && <ModelSample proposal={proposal} close={() => setSample('seen')} />}
    </section>
  );
}

function Definition({ draft, model }: { draft: ModelDraft; model: Model | null }) {
  const before = model?.definition;
  return (
    <dl className="grid min-w-0 gap-3">
      {(['name', 'grain', 'description'] as const).map(key => (
        <div key={key}>
          <dt className="text-control font-medium text-ink-2">{t(`modelsUi.${key}`)}</dt>
          {before && draft[key] !== before[key] && (
            <dd className="text-ink-2">{t('modelsUi.previous')} <bdi>{before[key]}</bdi></dd>
          )}
          <dd><bdi>{draft[key]}</bdi></dd>
        </div>
      ))}
    </dl>
  );
}

// A gap between flex items stays on the correct side even when both values
// read left to right inside a right-to-left page.
export function ModelColumn({ name, type }: { name: string; type: string }) {
  return (
    <span className="inline-flex min-w-0 max-w-full flex-wrap items-baseline gap-x-2 gap-y-1">
      <bdi className="min-w-0 wrap-anywhere">{name}</bdi>
      <span className="inline-flex shrink-0 items-baseline gap-2 text-control text-ink-2"> · <bdi>{type}</bdi></span>
    </span>
  );
}

function FieldSummary({ field, type, title }: { field: FieldDraft; type: string; title?: MessageKey }) {
  const unit = field.unit === 'riyal' ? currencyName() : field.unit === 'halala' ? t('modelsUi.halala') : field.unit;
  return (
    <div className="min-w-0">
      {title && <p className="text-control font-medium text-ink-2">{t(title)}</p>}
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <p className="min-w-0 wrap-anywhere">
          <strong className="font-semibold"><bdi>{field.label}</bdi></strong> · <ModelColumn name={field.column} type={type} />
        </p>
        <p className="text-control">{t(`modelsUi.${field.meaning}`)}{unit && <> · <bdi>{unit}</bdi></>}</p>
      </div>
      <p className="text-ink-2"><bdi>{field.description}</bdi></p>
    </div>
  );
}

function Impact({ names }: { names: string[] }) {
  if (!names.length) return <p>{t('modelsUi.noImpact')}</p>;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-semibold">{t('modelsUi.impact')}</h3>
      <ul className="list-disc ps-6">
        {names.map((name, i) => <li key={i}><bdi>{name}</bdi></li>)}
      </ul>
      <p>{t('modelsUi.impactEffect')}</p>
    </section>
  );
}

export function ModelSample({ proposal, close }: { proposal: Proposal; close: () => void }) {
  const { draft, sample } = proposal;
  const numeric = numericColumns(sample);
  // The review has at most ten rows, so the browser can size each column
  // from its contents instead of reserving the full results table's widths.
  return (
    <Dialog title={t('modelsUi.sample')} onClose={close} onSubmit={close}
      actions={<Button className={modelAction} onClick={close}>{t('action.close')}</Button>}>
      <div role="region" aria-label={t('modelsUi.sample')} tabIndex={0}
        className={`${tableFrameClass} mt-1 max-h-96 min-h-0 min-w-0 max-w-full`}>
        <table className="w-full table-auto border-separate border-spacing-0 text-control">
          <thead className="sticky top-0 bg-panel">
            <tr>
              {draft.fields.map(({ column, label }, i) => (
                <th key={column} scope="col" title={column}
                  className={`${headCellClass} min-w-28 whitespace-normal! wrap-anywhere max-phone:min-w-20 ${numeric[i] ? 'text-end!' : ''}`}>
                  <bdi>{label}</bdi>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sample.rows.map((row, index) => (
              <tr key={index} className={bodyRowClass}>
                {draft.fields.map(({ column, meaning, unit }, i) => (
                  <td key={column} className={`${bodyCellClass} ${numeric[i] ? 'text-end whitespace-nowrap' : 'text-start wrap-anywhere'}`}>
                    <bdi>
                      <CellText cell={row[i] ?? null} raw={meaning === 'identifier' || isIdColumn(column)}
                        money={meaning === 'money' && unit === 'riyal'} />
                    </bdi>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!sample.rows.length && <EmptyState message={t('modelsUi.noRows')} />}
    </Dialog>
  );
}
