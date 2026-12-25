import { useId, useState, type FormEvent } from 'react';

import type { Model, ModelField, ModelStep, NewDerived } from '../../api/catalogTypes';
import { currencyName } from '../../components/currency';
import { Button } from '../../components/Button';
import { Field, inputClass, RequestError } from '../../components/form';
import { t } from '../../i18n';
import { columnKind } from '../builder/columnKind';
import { canSum, filterProblem, nameProblem, newDerived, readStep } from './derived';

const focusSpace = 'scroll-mt-3 scroll-mb-3 max-phone:scroll-mt-16 max-[320px]:scroll-mt-28';
export const derivedAction = `${focusSpace} min-h-11 min-w-11 h-auto! max-w-full whitespace-normal! wrap-anywhere py-1.5`;
export const derivedInput = `${inputClass} ${focusSpace} min-h-11! min-w-11!`;

export function unitLabel(field: ModelField) {
  if (field.meaning === 'money') return field.unit === 'riyal' ? currencyName() : t('derivedUi.halala');
  return field.unit;
}

export type StepFields = NonNullable<ReturnType<typeof readStep>>;

export function Calculation({ fields: { field, filter }, value }: { fields: StepFields; value?: string }) {
  return (
    <p className="text-ink-2">
      {field ? <>{t('builder.fn.sum')} <bdi>{field.label}</bdi></> : t('builder.fn.count')}
      {filter && <> · <bdi>{filter.label}</bdi> {t('builder.op.eq')} <bdi>{value}</bdi></>}
    </p>
  );
}

interface FormProps {
  model: Model;
  folderId: number;
  destination: string;
  onSave: (body: NewDerived) => void;
  pending: boolean;
  error: unknown;
}

function FieldNote({ field }: { field: ModelField }) {
  return (
    <p className="text-body text-ink-2">
      <bdi className="font-medium">{field.label}</bdi>
      {field.unit && <> · <bdi>{unitLabel(field)}</bdi></>}
      <span className="block" dir="auto">{field.description}</span>
    </p>
  );
}

function Operation({ model, value, onChange }: { model: Model; value: string; onChange: (key: string) => void }) {
  const sums = model.definition.fields.filter(canSum);
  const field = sums.find((item) => item.key === value);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Field label={t('derivedUi.operation')}>
        {(attrs) => (
          <select {...attrs} value={value} className={derivedInput} onChange={(e) => onChange(e.target.value)}>
            <option value="">{t('builder.fn.count')}</option>
            {sums.map((item) => (
              <option key={item.key} value={item.key}>
                {t('builder.fn.sum')} {item.label} · {unitLabel(item)}
              </option>
            ))}
          </select>
        )}
      </Field>
      {field ? <FieldNote field={field} /> : <p className="text-ink-2">{t('catalogHome.grain')} · <bdi>{model.definition.grain}</bdi></p>}
    </div>
  );
}

interface FilterProps {
  fields: ModelField[];
  field?: ModelField;
  value: string;
  choose: (key: string) => void;
  change: (value: string) => void;
  attempted: boolean;
}

function Filter({ fields, field, value, choose, change, attempted }: FilterProps) {
  const choices = fields.filter((item) => columnKind(item.data_type) !== 'other');
  if (!choices.length) return null;
  const kind = field && columnKind(field.data_type);
  const problem = field && (attempted || value) ? filterProblem(field, value) : null;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Field label={t('derivedUi.filter')}>
        {(attrs) => (
          <select {...attrs} className={derivedInput} value={field?.key ?? ''} onChange={(e) => choose(e.target.value)}>
            <option value="">{t('derivedUi.allRows')}</option>
            {choices.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
          </select>
        )}
      </Field>
      {field && (
        <>
          <Field label={t('builder.op.eq')} error={problem ?? undefined}>
            {(attrs) => (
              <input {...attrs} name="filter" className={derivedInput} required dir={kind === 'text' ? 'auto' : 'ltr'}
                type={kind === 'date' ? 'date' : 'text'} inputMode={kind === 'number' ? 'decimal' : undefined}
                value={value} onChange={(e) => change(e.target.value)} />
            )}
          </Field>
          <FieldNote field={field} />
        </>
      )}
    </div>
  );
}

export function DerivedForm({ model, folderId, destination, onSave, pending, error }: FormProps) {
  const summaryId = useId();
  const [name, setName] = useState('');
  const [measure, setMeasure] = useState('');
  const [condition, setCondition] = useState('');
  const [value, setValue] = useState('');
  const [attempted, setAttempted] = useState(false);
  const filter = model.definition.fields.find((field) => field.key === condition);
  const step: ModelStep = measure ? { operation: 'sum', field: measure } : { operation: 'count' };
  if (condition) {
    step.filter_field = condition;
    step.filter_value = value;
  }
  const fields = readStep(model, step);
  const invalid = Boolean(nameProblem(name)) || !fields;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setAttempted(true);
    const draft = newDerived(model, folderId, name, step);
    if (draft) onSave(draft);
    else event.currentTarget.querySelector<HTMLInputElement>(nameProblem(name) ? '[name=name]' : '[name=filter]')?.focus();
  }

  return (
    <form onSubmit={submit} noValidate aria-busy={pending} className="flex min-w-0 flex-col gap-4 wrap-anywhere">
      <fieldset disabled={pending} className="grid min-w-0 gap-3">
        <Field label={t('question.name')} error={attempted || name ? nameProblem(name) ?? undefined : undefined}>
          {(attrs) => (
            <input {...attrs} name="name" autoFocus className={derivedInput} dir="auto" required
              value={name} onChange={(e) => setName(e.target.value)} />
          )}
        </Field>
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          <Operation model={model} value={measure} onChange={setMeasure} />
          <Filter fields={model.definition.fields} field={filter} value={value} change={setValue}
            choose={(key) => { setCondition(key); setValue(''); }} attempted={attempted} />
        </div>
      </fieldset>
      <div className="flex min-w-0 items-center gap-4 border-t border-seam pt-3 max-phone:flex-col max-phone:items-stretch">
        <div id={summaryId} className="flex min-w-0 flex-col gap-1 text-ink-2 phone:flex-1">
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
            {fields && (fields.field || fields.filter) && <Calculation fields={fields} value={step.filter_value} />}
            <p className="min-w-0">{t('question.folder')} · <bdi className="font-medium wrap-anywhere">{destination}</bdi></p>
          </div>
          <p className="text-control">{t('derivedUi.saveNote')}</p>
          <RequestError error={error} />
        </div>
        <Button type="submit" variant="primary" aria-describedby={summaryId}
          className={`${derivedAction} shrink-0 max-phone:w-full`} disabled={pending || (attempted && invalid)}>
          {pending ? t('form.saving') : t(error ? 'action.retry' : 'question.save')}
        </Button>
      </div>
    </form>
  );
}
