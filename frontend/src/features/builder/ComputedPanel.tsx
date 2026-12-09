import { useState } from 'react';

import type { ComputedColumn, ComputedType } from '../../api/builder';
import { inputClass } from '../../components/form';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { textProblem } from './fieldProblems';
import { Field, FieldError, FullSegmented, MONO_INPUT } from './Options';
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

/**
 * A computed column: a name and a one-row SQL expression, written by someone who knows SQL. It carries its
 * type because the browser cannot read it from the expression and conditions follow the type.
 */
export function ComputedPanel({ anchor, index, onSave, onRemove, onClose }: ComputedPanelProps) {
  const { def } = useBuilderEnv();
  const current = index === null ? undefined : def.computed[index];
  const [name, setName] = useState(current?.name ?? '');
  const [expr, setExpr] = useState(current?.expr ?? '');
  const [type, setType] = useState<ComputedType>(current?.type ?? 'number');
  const taken = def.computed.some((column, position) => position !== index && column.name === name);
  const nameError = name === '' ? null : (taken ? 'builder.err.duplicate' : textProblem('name', name));
  const exprError = expr === '' ? null : textProblem('expr', expr);
  const ready = name !== '' && expr !== '' && nameError === null && exprError === null;
  const done = () => ready && onSave({ name, expr, type });
  return (
    <Panel title={t('builder.computed_title')} anchor={anchor} onClose={onClose} onDone={done}>
      <PanelBody>
        <Field label={t('builder.computed_name')}>
          {(id) => <input id={id} value={name} onChange={(event) => setName(event.target.value)} dir="ltr" spellCheck={false} aria-invalid={nameError !== null} className={MONO_INPUT} />}
        </Field>
        {nameError !== null && <FieldError>{t(nameError)}</FieldError>}
        <Field label={t('builder.computed_expr')} hint={t('builder.computed_hint')}>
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
        </Field>
        {exprError !== null && <FieldError>{t(exprError)}</FieldError>}
        <Field label={t('builder.computed_type')}>
          {() => (
            <FullSegmented
              label={t('builder.computed_type')}
              value={type}
              options={TYPES.map((value) => ({ value, label: t(`builder.type.${value}`) }))}
              onChange={setType}
            />
          )}
        </Field>
      </PanelBody>
      <PanelFooter {...(onRemove === undefined ? {} : { onRemove })} onDone={done} doneDisabled={!ready} />
    </Panel>
  );
}
