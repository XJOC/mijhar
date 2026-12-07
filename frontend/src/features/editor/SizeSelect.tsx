import { useId } from 'react';

import { inputClass } from '../../components/form';

interface SizeSelectProps {
  label: string;
  value: number;
  options: readonly number[];
  /** The word shown for each option; the number itself when left out. */
  optionLabel?: (value: number) => string;
  disabled: boolean;
  onChange: (value: number) => void;
}

/** A labelled list of sizes, such as a card's width in columns or its height in rows. */
export function SizeSelect({ label, value, options, optionLabel, disabled, onChange }: SizeSelectProps) {
  const id = useId();
  return (
    <span className="flex items-center gap-2">
      <label htmlFor={id} className="text-label text-ink-2">
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        className={`${inputClass} w-auto ${optionLabel === undefined ? 'font-mono text-figure' : ''}`}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {optionLabel === undefined ? option : optionLabel(option)}
          </option>
        ))}
      </select>
    </span>
  );
}
