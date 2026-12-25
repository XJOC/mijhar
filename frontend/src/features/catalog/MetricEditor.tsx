import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import type { Impact, Metric, MetricDraft, Model, ModelField } from '../../api/catalogTypes';
import { ApiError } from '../../api/client';
import { canRetry } from '../../api/errors';
import { handleDirectAccessError } from '../../api/session';
import { currencyName } from '../../components/currency';
import { Button } from '../../components/Button';
import { Field, inputClass } from '../../components/form';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { textLength } from '../builder/validateText';
import { watchBoardLink } from '../dashboards/boardJumpAccess';
import { formatNumber, isDecimalText } from '../dashboards/charts/format';
import { asDraft, changeField, forgetMetricResults, formulaIssue, moneyFields, readImpact, unchanged, type AmountField, type Reading } from './metricDraft';

export const metricAction = 'min-h-11 min-w-11 h-auto! max-w-full whitespace-normal! wrap-anywhere py-2';
const control = inputClass + ' min-h-11! min-w-0';
const actions = 'flex flex-wrap items-center gap-3';

export function unitLabel(unit: string) {
  if (unit === 'riyal') return currencyName();
  if (unit === 'halala') return t('metricsUi.halala');
  return t('metricsUi.unknownUnit');
}

type EditorProps = {
  model: Model;
  metric: Metric | null;
  saved: boolean;
  onBack: () => void;
  onSaved: (metric: Metric) => void;
  onFailure: (error: unknown) => void;
};

export function MetricEditor({ model, metric, saved, onBack, onSaved, onFailure }: EditorProps) {
  const [draft, setDraft] = useState<MetricDraft>(() => metric ? asDraft(metric) : {
    model_id: model.id, revision: 0, name: '', formula: { unit: '', gross: '', returns: '' },
  });
  const [proposal, setProposal] = useState<MetricDraft | null>(null);
  const fields = moneyFields(model.definition.fields);
  const stopped = metric?.active === false;
  function reset() {
    if (metric) setDraft(asDraft(metric));
    setProposal(null);
  }
  const form = (
    <MetricForm draft={draft} metric={metric} fields={fields} setDraft={setDraft} preview={setProposal} back={onBack} />
  );
  const current = metric && !stopped && !formulaIssue(metric.formula, fields) ? metric : null;
  const reading = proposal ?? current;
  const heading = <EditorHeading model={model} metric={metric} proposal={proposal} saved={saved} />;
  return (
    <section className="@container min-w-0 text-body wrap-anywhere">
      {reading ? (
        <ImpactStep key={proposal ? 'review' : 'current'} heading={heading} draft={reading} proposed={!!proposal} stopped={stopped} fields={fields}
          onFailure={onFailure} onSaved={onSaved} onCancel={proposal ? reset : onBack}>
          {saved ? <Button className={metricAction} onClick={onBack}>{t('metricsUi.back')}</Button> : form}
        </ImpactStep>
      ) : (
        <div className="flex flex-col gap-4" onKeyDown={event => { if (event.key === 'Escape') onBack(); }}>
          {heading}
          {form}
        </div>
      )}
    </section>
  );
}

function EditorHeading({ model, metric, proposal, saved }: Pick<EditorProps, 'model' | 'metric' | 'saved'> & {
  proposal: MetricDraft | null;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const selected = proposal ?? metric;
  return (
    <div>
      {saved && <p role="status" className="font-medium">{t('metricsUi.saved')}</p>}
      <h2 ref={heading} tabIndex={-1} className="text-title font-semibold outline-none">
        {proposal && <>{t('metricsUi.review')} · </>}
        <bdi>{selected?.name ?? t('metricsUi.create')}</bdi>
      </h2>
      <p className="text-ink-2">
        {t('metricsUi.source')} <bdi>{model.definition.name}</bdi>
        {metric && <> · {t(metric.active === false ? 'metricStatus.stoppedVersion' : 'metricsUi.revision')}{' '}
          <bdi className="font-figure">{metric.revision}</bdi></>}
        {selected && <> · {unitLabel(selected.formula.unit)}</>}
      </p>
      {metric?.active === false && !proposal && <p className="mt-2">{t('metricStatus.hint')}</p>}
    </div>
  );
}

type FormProps = {
  draft: MetricDraft;
  metric: Metric | null;
  fields: ModelField[];
  setDraft: (draft: MetricDraft) => void;
  preview: (draft: MetricDraft) => void;
  back: () => void;
};

export function MetricForm({ draft, metric, fields, setDraft, preview, back }: FormProps) {
  const { formula } = draft;
  const name = draft.name.trim();
  const complete = formula.gross && formula.returns;
  const issue = complete && formulaIssue(formula, fields);
  const changedUnit = metric && formula.unit && metric.formula.unit !== formula.unit;
  const invalidName = textLength(name) > 120 || /\p{Cc}/u.test(name);
  const stopped = metric?.active === false;
  const valid = name && !invalidName && complete && !issue && !changedUnit && (stopped || !unchanged(draft, metric));
  const addsDiscounts = metric && !metric.formula.discounts && formula.discounts;
  const label = !metric ? 'metricsUi.previewNew' : addsDiscounts ? 'metricsUi.previewDiscounts' : 'metricsUi.preview';
  return (
    <form className="flex min-w-0 flex-col gap-3"
      onSubmit={event => {
        event.preventDefault();
        if (valid) preview({ ...draft, name });
      }}>
      <Field label={t('metricsUi.name')} error={invalidName ? 'metricsUi.invalidName' : undefined}>
        {props => <input {...props} value={draft.name} className={control} required dir="auto"
          onChange={event => setDraft({ ...draft, name: event.target.value })} />}
      </Field>
      <div className="grid min-w-0 grid-cols-1 gap-3 @3xl:grid-cols-3">
        {(['gross', 'returns', 'discounts'] as const).map(part => (
          <AmountSelect key={part} part={part} fields={fields} value={formula[part] ?? ''}
            onChange={key => setDraft({ ...draft, formula: changeField(formula, part, key, fields) })} />
        ))}
      </div>
      {changedUnit || issue ? (
        <p role="alert" className="text-body text-down">
          {changedUnit ? t('metricsUi.fixedUnit') : issue && t(`metricsUi.${issue}`)}
        </p>
      ) : <p className="text-ink-2">{t('metricsUi.formulaHelp')}</p>}
      <div className={actions}>
        <Button className={metricAction} variant="primary" type="submit" disabled={!valid}>
          {t(stopped ? 'metricStatus.preview' : label)}
        </Button>
        <Button className={metricAction} onClick={back}>{t('action.cancel')}</Button>
      </div>
    </form>
  );
}

function AmountSelect({ part, fields, value, onChange }: {
  part: AmountField; fields: ModelField[]; value: string; onChange: (key: string) => void;
}) {
  const optional = part === 'discounts';
  const missing = value && !fields.some(field => field.key === value);
  return (
    <Field label={t(`metricsUi.${part}`)}>
      {props => (
        <select {...props} className={control} required={!optional} value={value} onChange={event => onChange(event.target.value)}>
          {missing && <option value={value} disabled>{t('metricStatus.missing')}</option>}
          <option value="">{t(optional ? 'metricsUi.noDiscounts' : 'metricsUi.choose')}</option>
          {fields.map(field => (
            <option key={field.key} value={field.key}>{field.label} · {unitLabel(field.unit ?? '')}</option>
          ))}
        </select>
      )}
    </Field>
  );
}

type StepProps = Pick<EditorProps, 'onSaved' | 'onFailure'> & {
  draft: MetricDraft;
  proposed: boolean;
  stopped: boolean;
  fields: ModelField[];
  heading: ReactNode;
  children: ReactNode;
  onCancel: () => void;
};

type Ready = { reading: Reading; signal: AbortSignal; fail: (error: unknown) => void };

function useImpact({ draft, proposed, onFailure }: StepProps) {
  const client = useQueryClient();
  const [ready, setReady] = useState<Ready | 'retry'>();
  const [attempt, repeat] = useState(0);
  useLayoutEffect(() => {
    const watch = watchBoardLink(client);
    if (!watch) return;
    const { signal, access } = watch;
    const fail = (error: unknown) => {
      if (signal.aborted) return;
      handleDirectAccessError(client, access, error);
      if (error instanceof ApiError && error.status === 404) {
        void client.invalidateQueries({ queryKey: ['catalog', 'home'] });
      }
      onFailure(error);
    };
    void readImpact(draft, proposed, signal).then(reading => {
      if (reading && !signal.aborted) setReady({ reading, signal, fail });
    }, (error: unknown) => {
      if (signal.aborted) return;
      if (canRetry(error) && !(error instanceof ApiError && error.status === 409)) setReady('retry');
      else fail(error);
    });
    return watch.close;
  }, [client, draft, proposed, onFailure, attempt]);
  function retry() {
    setReady(undefined);
    repeat(n => n + 1);
  }
  return { ready, retry };
}

function ImpactStep(props: StepProps) {
  const { heading, draft, fields, children, onCancel, onSaved } = props;
  const client = useQueryClient();
  const { ready, retry } = useImpact(props);
  const [pending, setPending] = useState<Reading>();
  if (!ready || ready === 'retry' || ready.signal.aborted) {
    return (
      <div className="flex flex-col gap-4" onKeyDown={event => { if (event.key === 'Escape') onCancel(); }}>
        {heading}
        <div aria-live="polite">
          {ready === 'retry' ? <p role="alert">{t('metricsUi.unavailable')}</p> : <Skeleton />}
        </div>
        <div className={actions}>
          {ready === 'retry' && <Button className={metricAction} onClick={retry}>{t('action.retry')}</Button>}
          <Button className={metricAction} onClick={onCancel}>{t('action.cancel')}</Button>
        </div>
      </div>
    );
  }
  const { reading, signal, fail } = ready;
  const { uses, decision } = reading;
  const busy = pending === reading;
  async function decide(save: boolean) {
    if (busy || !decision || signal.aborted) return;
    setPending(reading);
    try {
      if (!save) {
        await decision.cancel();
        if (!signal.aborted) onCancel();
        return;
      }
      const result = await decision.apply();
      if (!result || signal.aborted) return;
      forgetMetricResults(client, uses);
      onSaved(result);
    } catch (error) {
      fail(error);
    }
  }
  return (
    <div className="flex flex-col gap-4" onKeyDown={event => {
      if (event.key === 'Escape') {
        if (decision) void decide(false);
        else onCancel();
      }
    }}>
      {heading}
      <div className="flex flex-col gap-3" aria-live="polite">
        {decision && <Calculation draft={draft} fields={fields} />}
        <MetricImpact uses={uses} proposed={!!decision} stopped={props.stopped} unit={draft.formula.unit} />
      </div>
      {decision ? (
        <Confirmation draft={draft} stopped={props.stopped} used={uses.length > 0} busy={busy} decide={save => void decide(save)} />
      ) : children}
    </div>
  );
}

function Calculation({ draft, fields }: { draft: MetricDraft; fields: ModelField[] }) {
  const formula = draft.formula;
  const field = (key: string) => fields.find(item => item.key === key)?.label;
  return (
    <p className="flex flex-wrap items-center gap-2">
      <span>{t('metricsUi.calculation')}</span>
      <bdi>{field(formula.gross)}</bdi> {t('metricsUi.minus')} <bdi>{field(formula.returns)}</bdi>
      {formula.discounts && <>{t('metricsUi.minus')} <bdi>{field(formula.discounts)}</bdi></>}
    </p>
  );
}

function Confirmation({ draft, stopped, used, busy, decide }: {
  draft: MetricDraft; stopped: boolean; used: boolean; busy: boolean; decide: (save: boolean) => void;
}) {
  const publish = draft.id === undefined ? 'metricsUi.publish' : used ? 'metricsUi.applyAll' : 'metricsUi.apply';
  return (
    <div className="flex flex-col gap-3">
      {used && <p>{t(stopped ? 'metricStatus.effect' : 'metricsUi.effect')}</p>}
      <div className={actions} aria-busy={busy}>
        <Button className={metricAction} variant="primary" disabled={busy} onClick={() => decide(true)}>
          {busy ? t('state.loading') : t(stopped ? 'metricStatus.confirm' : publish)}
        </Button>
        <Button className={metricAction} disabled={busy} onClick={() => decide(false)}>{t('metricsUi.cancelPreview')}</Button>
      </div>
    </div>
  );
}

export function MetricImpact({ uses, proposed, unit, stopped = false }: {
  uses: Impact[]; proposed: boolean; unit: string; stopped?: boolean;
}) {
  if (!uses.length) return <p className="text-ink-2">{t('metricsUi.noUses')}</p>;
  return (
    <ul className="divide-y divide-seam border-y border-seam">
      {uses.map(use => (
        <li key={use.widget_id} className="min-w-0 py-4">
          <h3 className="text-title-card font-semibold"><bdi>{use.dashboard}</bdi></h3>
          <Scope text={use.scope} />
          <dl className="flex flex-wrap gap-4">
            {stopped ? (
              <div className="min-w-0 flex-1 basis-48">
                <dt className="text-control text-ink-2">{t('metricStatus.before')}</dt>
                <dd>{t('metricStatus.beforeUnavailable')}</dd>
              </div>
            ) : <Figure label={t('metricsUi.before')} value={use.before} unit={unit} />}
            {proposed && <Figure label={t('metricsUi.after')} value={use.after} unit={unit} />}
            {proposed && !stopped && <Difference delta={use.delta} unit={unit} />}
          </dl>
        </li>
      ))}
    </ul>
  );
}

/** The server's `branch · from – to`. The dates are read off its end and stand apart, so an Arabic branch does not swap them. */
function Scope({ text }: { text: string }) {
  const [, name = text, from, to] = /^(.*) · (…|[\d-]{10}) – (…|[\d-]{10})$/s.exec(text) ?? [];
  return (
    <p className="mb-3 text-control text-ink-2">
      <bdi>{name === '*' ? t('metricsUi.allBranches') : name}</bdi>
      {from !== undefined && <> · <bdi dir="ltr">{from}</bdi> – <bdi dir="ltr">{to}</bdi></>}
    </p>
  );
}

function Difference({ delta, unit }: { delta?: string; unit: string }) {
  if (delta == null || !isDecimalText(delta)) return null;
  const label = !/[1-9]/.test(delta) ? 'metricsUi.equal' : delta.startsWith('-') ? 'metricsUi.down' : 'metricsUi.up';
  return <Figure label={t(label)} value={delta.replace(/^[+-]/, '')} unit={unit} />;
}

function Figure({ label, value, unit }: { label: string; value?: string; unit: string }) {
  return (
    <div className="min-w-0 flex-1 basis-48">
      <dt className="text-control text-ink-2">{label}</dt>
      <dd>
        {value != null && isDecimalText(value) ? (
          <>
            <bdi dir="ltr" className="font-figure text-figure-kpi font-bold max-phone:text-figure-kpi-phone">
              {formatNumber(value)}
            </bdi>{' '}
            <span className="text-label text-ink-2">{unitLabel(unit)}</span>
          </>
        ) : t('metricsUi.noRows')}
      </dd>
    </div>
  );
}
