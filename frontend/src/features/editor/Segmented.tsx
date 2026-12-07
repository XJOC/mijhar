import { useId } from 'react';

interface SegmentedProps {
  label: string;
  value: number;
  options: readonly number[];
  /** The word on each segment. */
  optionLabel: (value: number) => string;
  /** The name read out for each segment, when the word alone is not enough (a bare "3"). */
  optionName?: (value: number) => string;
  onChange: (value: number) => void;
}

const SEGMENT =
  'h-7 min-w-8.5 rounded-sm px-2.5 text-label text-muted transition-colors duration-150 ease-standard hover:text-ink aria-pressed:bg-panel-2 aria-pressed:font-medium aria-pressed:text-ink aria-pressed:shadow-[inset_0_0_0_1px_var(--color-seam-strong)]';

/** A labelled row of pressed-or-not buttons, one value at a time, such as a card's width. */
export function Segmented({ label, value, options, optionLabel, optionName, onChange }: SegmentedProps) {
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
