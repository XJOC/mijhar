import { useId } from 'react';

import { LockButton } from '../dashboards/Lock';

interface SegmentedProps<T extends string | number> {
  label: string;
  /** The label is read out only: the segments say what they choose. */
  hideLabel?: boolean;
  value: T;
  options: readonly T[];
  /** The word on each segment. */
  optionLabel: (value: T) => string;
  /** The name read out for each segment, when the word alone is not enough (a bare "3"). */
  optionName?: (value: T) => string;
  onChange: (value: T) => void;
  /** Read only. */
  disabled?: boolean;
  /** One segment that is not this person's to pick: it shows a lock and says why when pressed. */
  locked?: { option: T; reason: string } | undefined;
}

const SEGMENT =
  'h-option min-w-8.5 rounded-sm px-2.5 text-label text-muted transition-colors duration-150 ease-standard hover:text-ink aria-pressed:bg-panel-2 aria-pressed:font-medium aria-pressed:text-ink aria-pressed:shadow-[inset_0_0_0_1px_var(--color-seam-strong)]';

/** A labelled row of pressed-or-not buttons, one value at a time, such as a card's width or a filter's source. */
export function Segmented<T extends string | number>({ label, hideLabel = false, value, options, optionLabel, optionName, onChange, disabled = false, locked }: SegmentedProps<T>) {
  const labelId = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <span id={labelId} className={hideLabel ? 'sr-only' : 'text-label text-muted'}>
        {label}
      </span>
      <div role="group" aria-labelledby={labelId} className="inline-flex gap-0.5 rounded-md border border-seam bg-bg p-0.75">
        {options.map((option) =>
          locked?.option === option ? (
            <LockButton key={option} reason={locked.reason} className={`${SEGMENT} inline-flex items-center gap-1.5`}>
              {optionLabel(option)}
            </LockButton>
          ) : (
            <button
              key={option}
              type="button"
              aria-pressed={value === option}
              aria-label={optionName?.(option)}
              disabled={disabled}
              onClick={() => onChange(option)}
              className={SEGMENT}
            >
              {optionLabel(option)}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
