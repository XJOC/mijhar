import { useId } from 'react';

interface SegmentedProps<T extends string | number> {
  label: string;
  value: T;
  options: readonly T[];
  /** The word on each segment. */
  optionLabel: (value: T) => string;
  /** The name read out for each segment, when the word alone is not enough (a bare "3"). */
  optionName?: (value: T) => string;
  onChange: (value: T) => void;
}

const SEGMENT =
  'h-7 min-w-8.5 rounded-sm px-2.5 text-label text-muted transition-colors duration-150 ease-standard hover:text-ink aria-pressed:bg-panel-2 aria-pressed:font-medium aria-pressed:text-ink aria-pressed:shadow-[inset_0_0_0_1px_var(--color-seam-strong)]';

/** A labelled row of pressed-or-not buttons, one value at a time, such as a card's width or a filter's source. */
export function Segmented<T extends string | number>({ label, value, options, optionLabel, optionName, onChange }: SegmentedProps<T>) {
  const labelId = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <span id={labelId} className="text-label text-muted">
        {label}
      </span>
      <div role="group" aria-labelledby={labelId} className="inline-flex gap-0.5 rounded-md border border-seam bg-bg p-0.75">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            aria-label={optionName?.(option)}
            onClick={() => onChange(option)}
            className={SEGMENT}
          >
            {optionLabel(option)}
          </button>
        ))}
      </div>
    </div>
  );
}
