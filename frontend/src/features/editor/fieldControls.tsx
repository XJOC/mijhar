import { useId } from 'react';

import type { Better } from '../../api/types';
import { t, type MessageKey } from '../../i18n';
import { HEADING, HINT } from './columnControls';

interface Choice<T extends string> {
  value: T;
  label: MessageKey;
}

interface ChoiceSegmentedProps<T extends string> {
  /** What the group is for, read out by screen readers. */
  label: string;
  value: T;
  options: readonly Choice<T>[];
  onChange: (value: T) => void;
  /** The tray as wide as its column (the default), or only as wide as its options. */
  inline?: boolean;
}

const SEGMENT =
  'h-option min-w-8.5 rounded-sm px-2.5 text-label whitespace-nowrap text-muted transition-colors duration-150 ease-standard hover:text-ink aria-pressed:bg-panel-2 aria-pressed:font-medium aria-pressed:text-ink aria-pressed:shadow-[inset_0_0_0_1px_var(--color-seam-strong)]';

/** A segmented control of named choices (DESIGN.md, Segmented control), on the ground colour. */
export function ChoiceSegmented<T extends string>({ label, value, options, onChange, inline = false }: ChoiceSegmentedProps<T>) {
  return (
    <div role="group" aria-label={label} className={`gap-0.5 rounded-md border border-seam bg-bg p-0.75 ${inline ? 'inline-flex' : 'flex'}`}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)} className={`${SEGMENT} ${inline ? '' : 'flex-1'}`}>
          {t(option.label)}
        </button>
      ))}
    </div>
  );
}

interface NumberFieldProps {
  label: MessageKey;
  value: string;
  onChange: (value: string) => void;
}

/** A 36px number field on the ground colour: LTR, mono, end-aligned (charts.md, "Card editor"). */
export function NumberField({ label, value, onChange }: NumberFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-label-small text-muted">
        {t(label)}
      </label>
      <input
        id={id}
        dir="ltr"
        inputMode="decimal"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-field w-full rounded-md border border-seam bg-bg px-2.5 text-end font-mono text-figure text-ink transition-colors duration-150 ease-standard hover:border-seam-strong focus:border-accent focus:outline-none"
      />
    </div>
  );
}

const BETTER: readonly Choice<Better>[] = [
  { value: 'up', label: 'editor.better_up' },
  { value: 'down', label: 'editor.better_down' },
];

/** "الاتجاه الأفضل" and a line saying what it does to the colours. */
export function BetterField({ value, onChange }: { value: Better; onChange: (value: Better) => void }) {
  return (
    <>
      <h2 className={`${HEADING} mt-1.5`}>{t('editor.better')}</h2>
      <ChoiceSegmented label={t('editor.better')} value={value} options={BETTER} onChange={onChange} />
      <p className={HINT}>{t(value === 'up' ? 'editor.better_hint_up' : 'editor.better_hint_down')}</p>
    </>
  );
}
