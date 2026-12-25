import { useState, type KeyboardEvent } from 'react';

import type { LastCondition, LastUnit } from '../../api/builder';
import { Icon } from '../../components/icons';
import { inputClass } from '../../components/form';
import { t } from '../../i18n';
import { dateProblem, numberProblem, textProblem, type TextKind } from './fieldProblems';
import { PRESETS, presetCondition, presetOf, type PresetId } from './conditionModel';
import { Field, FieldError, FIGURE_INPUT, SELECT_CLASS } from './Options';
import { LIMITS } from './validateText';

/** What a field holds, which decides how a typed value is checked. */
export type ValueType = 'text' | 'like' | 'number' | 'date';

export function valueProblem(type: ValueType, text: string) {
  if (type === 'number') {
    return numberProblem(text);
  }
  if (type === 'date') {
    return dateProblem(text);
  }
  const kind: TextKind = type === 'like' ? 'like' : 'value';
  return text === '' ? 'builder.err.required' : textProblem(kind, text);
}

const INPUT_MODE: Record<ValueType, 'text' | 'decimal'> = { text: 'text', like: 'text', number: 'decimal', date: 'text' };

/** Words are read in their own direction and the page's font; numbers and days run left to right. */
function inputLook(type: ValueType): { dir: 'auto' | 'ltr'; className: string } {
  return type === 'text' || type === 'like' ? { dir: 'auto', className: inputClass } : { dir: 'ltr', className: FIGURE_INPUT };
}

interface ListProps {
  label: string;
  type: ValueType;
  values: string[];
  onChange: (values: string[]) => void;
  /** What stands in the field without being added: "تم" takes it along. */
  onTyped: (text: string) => void;
}

/** Several values, each added with Enter and shown as a chip. Enter on an empty field confirms the editor. */
export function ChipsField({ label, type, values, onChange, onTyped }: ListProps) {
  const [pending, setPending] = useState('');
  const problem = pending === '' ? null : valueProblem(type, pending);
  const write = (text: string) => {
    setPending(text);
    onTyped(text);
  };
  const add = () => {
    if (pending !== '' && problem === null) {
      onChange(values.includes(pending) ? values : [...values, pending]);
      write('');
    }
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && pending !== '') {
      event.preventDefault();
      add();
    }
  };
  return (
    <>
      <Field label={label}>
        {(id) => (
          <div className="flex flex-col gap-2">
            {values.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {values.map((value) => (
                  <li key={value} className={`inline-flex h-option items-center gap-1 rounded-sm border border-seam-strong ps-2 pe-1 ${type === 'number' ? 'font-figure text-figure-small' : 'text-control'}`}>
                    <bdi>{value}</bdi>
                    <button
                      type="button"
                      aria-label={`${t('builder.remove')} ${value}`}
                      onClick={() => onChange(values.filter((item) => item !== value))}
                      className="grid size-5 place-items-center rounded-sm text-muted hover:bg-panel-2 hover:text-ink"
                    >
                      <Icon name="close" size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <input
              id={id}
              value={pending}
              onChange={(event) => write(event.target.value)}
              onKeyDown={onKey}
              spellCheck={false}
              inputMode={INPUT_MODE[type]}
              placeholder={t('builder.values_placeholder')}
              aria-invalid={problem !== null}
              {...inputLook(type)}
            />
          </div>
        )}
      </Field>
      {problem !== null && <FieldError>{t(problem)}</FieldError>}
    </>
  );
}

interface OneProps {
  label: string;
  type: ValueType;
  value: string;
  onChange: (value: string) => void;
}

/** One typed value, or one day. A day uses the browser's date field, which writes `YYYY-MM-DD`. */
export function OneValueField({ label, type, value, onChange }: OneProps) {
  const problem = value === '' ? null : valueProblem(type, value);
  return (
    <>
      <Field label={label}>
        {(id) => (
          <input
            id={id}
            type={type === 'date' ? 'date' : 'text'}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            spellCheck={false}
            inputMode={INPUT_MODE[type]}
            aria-invalid={problem !== null}
            {...inputLook(type)}
          />
        )}
      </Field>
      {problem !== null && <FieldError>{t(problem)}</FieldError>}
    </>
  );
}

/** "بين": two numbers or two days, both included. */
export function BetweenFields({ type, values, onChange }: { type: 'number' | 'date'; values: string[]; onChange: (values: string[]) => void }) {
  const at = (index: number) => values[index] ?? '';
  const set = (index: number, value: string) => onChange([index === 0 ? value : at(0), index === 1 ? value : at(1)]);
  return (
    <>
      <OneValueField label={t('builder.from')} type={type} value={at(0)} onChange={(value) => set(0, value)} />
      <OneValueField label={t('builder.to')} type={type} value={at(1)} onChange={(value) => set(1, value)} />
    </>
  );
}

const UNITS: LastUnit[] = ['day', 'month', 'quarter', 'year'];

function CustomPeriod({ condition, onChange }: { condition: LastCondition; onChange: (next: LastCondition) => void }) {
  return (
    <div className="flex flex-col gap-1.5 px-3 pb-1">
      <div className="flex gap-2">
        <input
          type="number"
          min={1}
          max={LIMITS.lastCount}
          value={condition.count}
          onChange={(event) => onChange({ ...condition, count: Number(event.target.value) })}
          aria-label={t('builder.period_count')}
          dir="ltr"
          className={`${inputClass} w-24 font-figure text-figure`}
        />
        <select
          value={condition.unit}
          onChange={(event) => onChange({ ...condition, unit: event.target.value as LastUnit })}
          aria-label={t('builder.period_unit')}
          className={`${SELECT_CLASS} flex-1`}
        >
          {UNITS.map((unit) => (
            <option key={unit} value={unit}>
              {t(`builder.unit.${unit}`)}
            </option>
          ))}
        </select>
      </div>
      <label className="flex items-center gap-2 text-label">
        <input
          type="checkbox"
          checked={condition.current}
          onChange={(event) => onChange({ ...condition, current: event.target.checked })}
          className="size-4 accent-accent"
        />
        {t('builder.period_current')}
      </label>
    </div>
  );
}

/** "فترة": the nine period buttons, and a period of your own: this many days, months, quarters or years. */
export function LastFields({ condition, onChange }: { condition: LastCondition; onChange: (next: LastCondition) => void }) {
  const preset = presetOf(condition);
  const [custom, setCustom] = useState(preset === null);
  const pick = (id: PresetId) => {
    setCustom(false);
    onChange(presetCondition(condition.column, id));
  };
  return (
    <>
      <div role="radiogroup" aria-label={t('builder.period')} className="grid grid-cols-2">
        {PRESETS.map((item) => (
          <label key={item.id} className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-label hover:bg-panel-2 max-phone:min-h-11">
            <input type="radio" name="period" checked={!custom && preset === item.id} onChange={() => pick(item.id)} className="size-4 accent-accent" />
            {t(`builder.preset.${item.id}`)}
          </label>
        ))}
        <label className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-label hover:bg-panel-2 max-phone:min-h-11">
          <input type="radio" name="period" checked={custom} onChange={() => setCustom(true)} className="size-4 accent-accent" />
          {t('builder.period_custom')}
        </label>
      </div>
      {custom && <CustomPeriod condition={condition} onChange={onChange} />}
      <p className="px-3 text-label text-muted text-pretty">{t('builder.period_hint')}</p>
    </>
  );
}
