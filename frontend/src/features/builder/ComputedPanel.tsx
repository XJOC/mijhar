import { useState } from 'react';

import type { ComputedColumn, ComputedType } from '../../api/builder';
import { inputClass } from '../../components/form';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { textProblem } from './fieldProblems';
import { columnKind } from './columnKind';
import { refWords } from './labels';
import { quoteName } from './sqlText';
import { questionTables } from './validateRefs';
import { isNumberText, nameRule } from './validateText';
import { Field, FieldError, FullSegmented, MONO_INPUT, SELECT_CLASS } from './Options';
import { Panel, PanelBody, PanelFooter } from './Panel';

interface ComputedPanelProps {
  anchor: HTMLElement | null;
  /** null for a new column. */
  index: number | null;
  onSave: (column: ComputedColumn) => void;
  onRemove?: () => void;
  onClose: () => void;
}

const TYPES: ComputedType[] = ['number', 'text', 'date'];

const OPERATIONS = ['plus', 'minus', 'times', 'divide', 'discount'] as const;
type Operation = (typeof OPERATIONS)[number];

export function formula(left: string, operation: Operation, right: string, literal: boolean): string {
  if (!left || !right || (literal && !isNumberText(right))) return '';
  if (operation === 'divide') return literal && Number(right) === 0 ? '' : `${left} / NULLIF(${right}, 0)`;
  if (operation === 'discount') {
    if (literal && (Number(right) < 0 || Number(right) > 100)) return '';
    return `${left} * (1 - ${right} / 100)`;
  }
  return `${left} ${{ plus: '+', minus: '-', times: '*' }[operation]} ${right}`;
}

function useCalculation() {
  const { def, schema, labels } = useBuilderEnv();
  const tables = questionTables(def);
  const fields = schema.tables.filter((item) => tables.includes(item.name)).flatMap((table) =>
    table.columns.filter((c) => columnKind(c.type) === 'number' && !nameRule(c.name))
      .map((c) => ({ name: refWords({ table: table.name, name: c.name }, def, labels), sql: `${quoteName(table.name)}.${quoteName(c.name)}`, id: c.primary_key || /_id$/i.test(c.name) })));
  const [left, pick] = useState(fields.find((f) => !f.id)?.sql ?? fields[0]?.sql ?? '');
  const [operation, select] = useState<Operation>('plus');
  const [right, choose] = useState('');
  const [value, change] = useState('');
  const result = formula(left, operation, right || value.trim(), !right);
  const choices = fields.map((f) => <option key={f.sql} value={f.sql}>{f.name}</option>);
  const inputs = <>
    <Field label={t('builder.calc_field')}>{(id) =>
      <select id={id} className={SELECT_CLASS} value={left} onChange={(event) => pick(event.target.value)}>{choices}</select>}
    </Field>
    <Field label={t('builder.operation')}>{(id) =>
      <select id={id} className={SELECT_CLASS} value={operation} onChange={(event) => select(event.target.value as Operation)}>
        {OPERATIONS.map((op) => <option key={op} value={op}>{t(`builder.${op}`)}</option>)}
      </select>}
    </Field>
    <Field label={t('builder.operand')}>{(id) =>
      <select id={id} className={SELECT_CLASS} value={right} onChange={(event) => choose(event.target.value)}>
        <option value="">{t('builder.literal')}</option>{choices}
      </select>}
    </Field>
    {!right && <Field label={t('builder.value_number')}>{(id) =>
      <input id={id} className={inputClass} dir="ltr" inputMode="decimal" maxLength={80} value={value} aria-invalid={!!value && !result}
        onChange={(event) => change(event.target.value)} />}</Field>}
  </>;
  return { result, inputs, available: fields.length > 0 };
}

export function ComputedPanel({ anchor, index, onSave, onRemove, onClose }: ComputedPanelProps) {
  const { def } = useBuilderEnv();
  const current = index === null ? undefined : def.computed[index];
  const [name, setName] = useState(current?.name ?? '');
  const [custom, setExpr] = useState(current?.expr ?? '');
  const calculation = useCalculation();
  const [quick, setQuick] = useState(!current && calculation.available);
  const expr = quick ? calculation.result : custom;
  const [type, setType] = useState<ComputedType>(current?.type ?? 'number');
  const taken = def.computed.some((column, position) => position !== index && column.name === name);
  const nameError = name === '' ? null : (taken ? 'builder.err.duplicate' : textProblem('name', name));
  const exprError = expr === '' ? null : textProblem('expr', expr);
  const ready = name !== '' && expr !== '' && nameError === null && exprError === null;
  const done = () => ready && onSave({ name, expr, type: quick ? 'number' : type });
  return (
    <Panel title={t('builder.computed_title')} anchor={anchor} onClose={onClose} onDone={done}>
      <PanelBody>
        <Field label={t('builder.computed_name')}>
          {(id) => <input id={id} value={name} onChange={(event) => setName(event.target.value)} dir="ltr" spellCheck={false} aria-invalid={nameError !== null} className={MONO_INPUT} />}
        </Field>
        {nameError !== null && <FieldError>{t(nameError)}</FieldError>}
        {calculation.available && <FullSegmented label={t('builder.computed_expr')} value={quick ? 'math' : 'formula'}
          options={[{ value: 'math', label: t('builder.math') }, { value: 'formula', label: t('builder.formula') }]}
          onChange={(mode) => { if (!current && quick && expr) setExpr(expr); setQuick(mode === 'math'); }} />}
        {quick ? calculation.inputs : <Field label={t('builder.computed_expr')} hint={t('builder.computed_hint')}>
          {(id) => (
            <textarea
              id={id}
              value={expr}
              onChange={(event) => setExpr(event.target.value)}
              dir="ltr"
              spellCheck={false}
              rows={3}
              aria-invalid={exprError !== null}
              className={`${inputClass} h-19 resize-y py-2 font-mono text-code`}
            />
          )}
        </Field>}
        {exprError !== null && <FieldError>{t(exprError)}</FieldError>}
        {!quick && <Field label={t('builder.computed_type')}>
          {() => (
            <FullSegmented
              label={t('builder.computed_type')}
              value={type}
              options={TYPES.map((value) => ({ value, label: t(`builder.type.${value}`) }))}
              onChange={setType}
            />
          )}
        </Field>}
      </PanelBody>
      <PanelFooter {...(onRemove === undefined ? {} : { onRemove })} onDone={done} doneDisabled={!ready} />
    </Panel>
  );
}
