import { useQuery } from '@tanstack/react-query';
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';

import { modelSourceColumns } from '../../api/catalog';
import type { Meaning, Model, ModelDraft, ModelField } from '../../api/catalogTypes';
import { ApiError } from '../../api/client';
import { currencyName } from '../../components/currency';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Field, inputClass } from '../../components/form';
import { Skeleton } from '../../components/Skeleton';
import { t, type MessageKey } from '../../i18n';
import { columnKind } from '../builder/columnKind';
import { PAGE_END } from '../workspace/shell';
import { Part, Rows } from './catalogParts';
import {
  createDraft, errorsFor, isReplacement, MAX_FIELDS, meaningsFor, newField, prepareDraft, previousField, textError,
  type Columns, type Draft, type EditField, type Source,
} from './modelDraft';
import { modelAction, modelActions, ModelColumn, useModelDecision } from './ModelReview';

type Props = Source & {
  model: Model | null;
  onDone: (model: Model | null) => void;
  onCancel: () => void;
};

const input = `${inputClass} min-h-11! min-w-0`;
const grid = 'grid min-w-0 grid-cols-1 gap-3 @xl:grid-cols-2';

export function ModelEditor(props: Props) {
  const { projectId, folderId, questionId, model } = props;
  if (model && (model.question_id !== questionId || model.project_id !== projectId)) {
    return <p role="alert">{t('state.not_found')}</p>;
  }
  const scope = [projectId, folderId, questionId, model?.id, model?.revision, model?.active].join('-');
  return <ModelSource {...props} key={scope} scope={scope} />;
}

function ModelSource(props: Props & { scope: string }) {
  const { projectId, folderId, questionId, model, onCancel, onDone } = props;
  const source = useQuery({
    queryKey: ['catalog', 'model-source', props.scope],
    queryFn: ({ signal }) => modelSourceColumns(questionId, projectId, folderId, signal),
    gcTime: 0,
    refetchOnMount: 'always',
    retry: false,
  });
  const columns = source.data?.columns ?? [];
  const { panel, preview, stop, clear } = useModelDecision(model, columns, onDone, onCancel);
  if (source.isPending || source.isFetching) return <Skeleton lines={6} />;
  if (source.error instanceof ApiError && [401, 403, 404].includes(source.error.status)) {
    return <p role="alert">{t('state.not_found')}</p>;
  }
  return (
    <section className="@container flex min-w-0 flex-col gap-4 text-body wrap-anywhere">
      {panel}
      {!panel && (source.isError || !columns.length) && (
        <div className="flex flex-col gap-3">
          <p role={source.isError ? 'alert' : 'status'}>
            {t(source.isError ? 'modelsUi.sourceError' : 'modelsUi.noColumns')}
          </p>
          <div className={modelActions}>
            <Button className={modelAction} onClick={onCancel}>{t('action.cancel')}</Button>
            <Button className={modelAction} onClick={() => void source.refetch()}>{t('action.retry')}</Button>
          </div>
        </div>
      )}
      {!clear && source.isSuccess && columns.length > 0 && (
        <ModelForm {...props} columns={columns} preview={preview} hidden={!!panel} />
      )}
      {!panel && model?.active && <StopModel model={model} stop={stop} />}
    </section>
  );
}

function StopModel({ model, stop }: { model: Model; stop: () => void }) {
  const [asking, ask] = useState(false);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-seam pt-4">
      <p className="text-ink-2">{t('modelsUi.stopEffect')}</p>
      <Button className={modelAction} variant="danger" onClick={() => ask(true)}>{t('modelsUi.stop')}</Button>
      {asking && (
        <Dialog title={t('modelsUi.stop')} onSubmit={stop} onClose={() => ask(false)} actions={<>
          <Button className={modelAction} onClick={() => ask(false)}>{t('action.cancel')}</Button>
          <Button className={modelAction} type="submit" variant="danger">{t('modelsUi.confirmStop')}</Button>
        </>}>
          <p className="text-body font-medium wrap-anywhere"><bdi>{model.definition.name}</bdi></p>
          <p className="text-body">{t('modelsUi.stopEffect')}</p>
        </Dialog>
      )}
    </div>
  );
}

type FormProps = Props & { columns: Columns; preview: (draft: ModelDraft) => void; hidden: boolean };

function ModelForm(props: FormProps) {
  const { columns, model, preview, onCancel, hidden } = props;
  const [draft, setDraft] = useState(() => createDraft(props, model, columns));
  const [attempt, setAttempt] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  useLayoutEffect(() => {
    if (!hidden && returning.current) reviewButton.current?.focus();
    returning.current = hidden;
  }, [hidden]);
  useLayoutEffect(() => {
    if (!attempt) return;
    const first = form.current?.querySelector<HTMLElement>('[aria-invalid=true], [role=alert]');
    first?.focus({ preventScroll: true });
    first?.scrollIntoView({ block: 'center' });
  }, [attempt]);
  function submit(event: FormEvent) {
    event.preventDefault();
    const ready = prepareDraft(draft, model, columns);
    if (ready) preview(ready);
    else setAttempt(n => n + 1);
  }
  if (hidden) return null;
  const invalid = attempt > 0 && !prepareDraft(draft, model, columns);
  return (
    <form ref={form} noValidate onSubmit={submit}
      className="flex min-w-0 flex-col gap-5 [&_:is(input,select,textarea,button,summary)]:scroll-mb-36">
      <Part className="flex flex-col gap-3">
        <h2 className="text-title font-semibold">
          {t(!model ? 'modelsUi.new' : model.active ? 'modelsUi.edit' : 'modelsUi.stopped')}
        </h2>
        <div className={grid}>
          <TextInput label="modelsUi.name" value={draft.name} attempted={!!attempt} limit={120}
            change={name => setDraft({ ...draft, name })} />
          <TextInput label="modelsUi.grain" value={draft.grain} attempted={!!attempt} limit={500}
            change={grain => setDraft({ ...draft, grain })} />
        </div>
        <TextInput label="modelsUi.description" value={draft.description} attempted={!!attempt} limit={2000}
          change={description => setDraft({ ...draft, description })} />
      </Part>
      <ModelFields model={model} draft={draft} columns={columns} attempted={!!attempt}
        change={fields => setDraft({ ...draft, fields })} />
      {invalid && <p role="alert" tabIndex={-1} className="text-down">{t('modelsUi.invalid')}</p>}
      <div className={`${modelActions} ${PAGE_END} z-1 justify-end border-t border-seam bg-page py-3 [@media(max-height:480px)]:static`}>
        <Button className={`${modelAction} max-phone:w-auto!`} onClick={onCancel}>{t('action.cancel')}</Button>
        <Button ref={reviewButton} className={`${modelAction} max-phone:w-auto! max-phone:flex-1`} type="submit" variant="primary">
          {t('modelsUi.preview')}
        </Button>
      </div>
    </form>
  );
}

type TextProps = {
  label: MessageKey; value: string; limit: number; attempted: boolean; error?: MessageKey;
  change: (text: string) => void;
};

function TextInput({ label, value, limit, attempted, error, change }: TextProps) {
  return (
    <Field label={t(label)} error={error ?? (attempted ? textError(value, limit) : undefined)}>
      {attrs => limit === 2000
        ? <textarea {...attrs} dir="auto" className={input} maxLength={limit} rows={2} value={value}
            onChange={e => change(e.target.value.replace(/[\r\n]+/g, ' '))} />
        : <input {...attrs} dir="auto" className={input} maxLength={limit} value={value}
            onChange={e => change(e.target.value)} />}
    </Field>
  );
}

type FieldsProps = {
  model: Model | null; draft: Draft; columns: Columns; attempted: boolean;
  change: (fields: EditField[]) => void;
};

function ModelFields({ draft, model, columns, attempted, change }: FieldsProps) {
  const { fields } = draft;
  const errors = attempted ? errorsFor(draft, model, columns) : [];
  const taken = new Set(fields.map(f => f.column));
  const free = columns.filter(c => !taken.has(c.name));
  const extra = free.filter(c => !model?.definition.fields.some(f => f.column === c.name));
  function update(index: number, patch: Partial<EditField>) {
    change(fields.map((field, i) => i === index ? { ...field, ...patch } : field));
  }
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <h3 className="text-title font-semibold">{t('modelsUi.fields')}</h3>
      <Rows>
        {fields.map((field, i) => (
          <FieldRow key={field.key ? 'key-' + field.key : 'new-' + field.column} field={field}
            previous={previousField(model, field)} free={free} errors={errors[i] ?? {}}
            type={columns.find(c => c.name === field.column)?.type ?? ''}
            update={patch => update(i, patch)} remove={() => change(fields.filter(f => f !== field))} />
        ))}
      </Rows>
      {!fields.length && <p role="status">{t('modelsUi.needField')}</p>}
      {extra.length > 0 && fields.length < MAX_FIELDS && fields.every(f => f.column) && (
        <Field label={t('modelsUi.add')}>
          {attrs => <select {...attrs} className={input} value=""
            onChange={e => change([...fields, newField(e.target.value)])}>
            <option value="" disabled>{t('modelsUi.pick')}</option>
            {extra.map(c => <option key={c.name} value={c.name}>{c.name} · {c.type}</option>)}
          </select>}
        </Field>
      )}
    </section>
  );
}

type RowProps = {
  field: EditField; type: string; free: Columns; previous?: ModelField;
  errors: ReturnType<typeof errorsFor>[number]; update: (patch: Partial<EditField>) => void; remove: () => void;
};

function FieldRow(props: RowProps) {
  const { field, type, previous, update, errors, remove } = props;
  const replaced = isReplacement(previous, field.column, type);
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{field.label || field.column || previous?.column}</legend>
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex min-w-0 max-w-full flex-wrap items-baseline gap-x-2 gap-y-1 font-medium">
            {replaced && t('modelsUi.previous')}
            <ModelColumn name={previous?.column ?? field.column} type={previous?.data_type ?? type} />
          </span>
          {!previous && <Button className={modelAction} onClick={remove}>{t('modelsUi.remove')}</Button>}
        </div>
        {previous && <Binding {...props} previous={previous} />}
        <div className={grid}>
          <TextInput label="modelsUi.label" value={field.label} attempted={false} limit={120}
            error={errors.label} change={label => update({ label })} />
          <MeaningInput {...props} />
        </div>
        <TextInput label="modelsUi.fieldDescription" value={field.description} attempted={false} limit={2000}
          error={errors.description} change={description => update({ description })} />
      </div>
    </fieldset>
  );
}

function Binding({ field, previous, free, type, errors, update }: RowProps & { previous: ModelField }) {
  const replacement = isReplacement(previous, field.column, type);
  const options = free.filter(c => meaningsFor(c.type).includes(previous.meaning));
  if (!options.length && !replacement) return null;
  if (!options.length && !field.column) {
    return <p role="alert" tabIndex={-1} className="text-down">{t('modelsUi.noReplacement')}</p>;
  }
  const picker = (
    <Field label={t('modelsUi.binding')} error={errors.column ?? (!field.column ? 'modelsUi.selectReplacement' : undefined)}>
      {attrs => (
        <select {...attrs} className={input} value={field.column} onChange={e => update({ column: e.target.value })}>
          <option value="" disabled={!replacement}>{t('modelsUi.pick')}</option>
          {field.column && <option value={field.column}>{field.column} · {type}</option>}
          {options.map(c => <option key={c.name} value={c.name}>{c.name} · {c.type}</option>)}
        </select>
      )}
    </Field>
  );
  if (replacement) return picker;
  return (
    <details>
      <summary className="min-h-11 cursor-pointer py-2 text-control font-medium">{t('modelsUi.relink')}</summary>
      {picker}
    </details>
  );
}

function MeaningInput({ field, type, previous, errors, update }: RowProps) {
  const choices = meaningsFor(type || previous?.data_type || '');
  const selected = field.meaning;
  function choose(meaning: Meaning | '') {
    update({ meaning, unit: undefined, confirmedIdentifier: meaning === 'identifier' && previous?.meaning === meaning });
  }
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Field label={t('modelsUi.meaning')} error={errors.meaning}>
        {attrs => (
          <select {...attrs} className={input} value={selected} disabled={!field.column}
            onChange={e => choose(choices.find(choice => choice === e.target.value) ?? '')}>
            <option value="">{t('modelsUi.chooseMeaning')}</option>
            {selected && !choices.includes(selected) && <option disabled value={selected}>{t(`modelsUi.${selected}`)}</option>}
            {choices.map(choice => <option key={choice} value={choice}>{t(`modelsUi.${choice}`)}</option>)}
          </select>
        )}
      </Field>
      {selected === 'identifier' && columnKind(type) === 'number' && previous?.meaning !== 'identifier' && (
        <label className="flex min-h-11 items-center gap-2 text-control">
          <input type="checkbox" checked={!!field.confirmedIdentifier} className="size-5 shrink-0 accent-accent"
            onChange={e => update({ confirmedIdentifier: e.target.checked })} />
          {t('modelsUi.confirmIdentifier')}
        </label>
      )}
      {selected === 'quantity' && (
        <TextInput label="modelsUi.unit" value={field.unit ?? ''} limit={64} attempted={false}
          error={errors.unit} change={unit => update({ unit })} />
      )}
      {selected === 'money' && (
        <Field label={t('modelsUi.currency')} error={errors.unit}>
          {attrs => (
            <select {...attrs} value={field.unit ?? ''} className={input} onChange={e => update({ unit: e.target.value })}>
              <option value="">{t('modelsUi.chooseCurrency')}</option>
              <option value="riyal">{currencyName()}</option>
              <option value="halala">{t('modelsUi.halala')}</option>
            </select>
          )}
        </Field>
      )}
    </div>
  );
}
