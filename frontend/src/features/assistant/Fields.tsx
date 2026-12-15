import type { SchemaTable } from '../../api/types';
import { Button } from '../../components/Button';
import { Field, inputClass } from '../../components/form';
import { t } from '../../i18n';
import { operations, validName, type Mapping, type Operation } from './api';

interface FieldProps {
  table: SchemaTable;
  fields: Mapping[];
  onChange: (fields: Mapping[]) => void;
}

function MappingRow({ table, field, change, remove }: {
  table: SchemaTable;
  field: Mapping;
  change: (field: Mapping) => void;
  remove: () => void;
}) {
  return (
    <div className="grid min-w-0 gap-2 rounded-md border border-seam p-2.5">
      <div className="grid min-w-0 gap-2 phone:grid-cols-2">
        <Field label={t('assistant.column')}>
          {(props) => (
            <select {...props} className={inputClass} value={field.column} onChange={e => change({ ...field, column: e.target.value })}>
              <option value="">{t('assistant.pick')}</option>
              {table.columns.map(c => <option key={c.name} value={c.name}>{c.name} · {c.type}</option>)}
            </select>
          )}
        </Field>
        <Field label={t('assistant.operation')}>
          {(props) => (
            <select {...props} className={inputClass} value={field.operation}
              onChange={e => change({ ...field, operation: e.target.value as Operation })}>
              {operations.map(op => <option key={op} value={op}>{t(`assistant.${op}`)}</option>)}
            </select>
          )}
        </Field>
      </div>
      <div className="grid min-w-0 grid-cols-[1fr_auto] items-end gap-2">
        <Field label={t('assistant.label')} error={field.label && !validName(field.label) ? 'assistant.invalid' : undefined}>
          {props => <input {...props} className={inputClass} dir="auto" value={field.label} maxLength={48}
            onChange={e => change({ ...field, label: e.target.value })} />}
        </Field>
        <Button onClick={remove}>{t('builder.remove')}</Button>
      </div>
    </div>
  );
}

export function Fields({ table, fields, onChange }: FieldProps) {
  return (
    <>
      <p className="text-label text-ink-2">{t('assistant.fields_hint')}</p>
      {fields.map((field, i) => (
        <MappingRow key={i} table={table} field={field}
          change={next => onChange(fields.map((f, j) => j === i ? next : f))}
          remove={() => onChange(fields.filter((_, j) => j !== i))} />
      ))}
      <Button className="min-h-field" disabled={fields.length >= 24}
        onClick={() => onChange([...fields, { column: '', label: '', operation: 'sum' }])}>{t('assistant.add')}</Button>
    </>
  );
}
