import { useId, type KeyboardEvent } from 'react';

import { nextTabIndex } from '../dashboards/tabs';

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: readonly { id: T; label: string }[];
  onChange: (value: T) => void;
}

/** A full-width segmented control: one choice of a few, read by screen readers as a radio group. */
export function Segmented<T extends string>({ label, value, options, onChange }: SegmentedProps<T>) {
  const labelId = useId();

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const at = options.findIndex((option) => option.id === value);
    const next = nextTabIndex(event.key, at, options.length, getComputedStyle(event.currentTarget).direction === 'rtl');
    const option = next === null ? undefined : options[next];
    if (next === null || option === undefined) {
      return;
    }
    event.preventDefault();
    onChange(option.id);
    event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span id={labelId} className="text-label text-muted">
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} onKeyDown={onKeyDown} className="flex rounded-sm border border-seam-strong p-0.5 max-phone:p-px">
        {options.map((option) => {
          const checked = option.id === value;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              onClick={() => onChange(option.id)}
              className={`h-option flex-1 rounded-sm px-2.5 text-control transition-colors duration-150 ease-standard max-phone:h-field ${checked ? 'bg-panel-2 font-medium text-ink' : 'text-muted hover:text-ink'}`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
