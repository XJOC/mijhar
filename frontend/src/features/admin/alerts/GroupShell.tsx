import { useId, type ReactNode } from 'react';

/** One group of the settings card: its name over its controls, groups separated by seams. */
export function Group({ title, children, count }: { title: string; children: ReactNode; count?: number }) {
  return (
    <section className="flex flex-col gap-3 border-b border-seam px-5 py-5 last:border-b-0 max-phone:px-4">
      <h2 className="text-control font-semibold">
        {title}
        {count !== undefined && <span className="ms-1.5 font-figure text-figure-small text-muted">{count}</span>}
      </h2>
      {children}
    </section>
  );
}

/** What was chosen before and stays as it is: its name and itself, with no control. */
export function Stated({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-label font-medium text-ink-2">{label}</span>
      <span className="text-control">{children}</span>
    </div>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <p className="text-label-small text-muted text-pretty">{children}</p>;
}

interface SegmentedFieldProps<T extends string> {
  label: string;
  value: T;
  options: readonly T[];
  optionLabel: (value: T) => string;
  onChange: (value: T) => void;
}

/** A labelled radio group drawn as one row of buttons, on the ground colour inside the settings column. */
export function SegmentedField<T extends string>({ label, value, options, optionLabel, onChange }: SegmentedFieldProps<T>) {
  const labelId = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <span id={labelId} className="sr-only">
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="flex gap-0.5 rounded-md border border-seam bg-bg p-0.75">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={value === option}
            onClick={() => onChange(option)}
            className="inline-flex h-option flex-1 items-center justify-center rounded-sm px-2.5 text-label text-muted transition-colors duration-150 ease-standard hover:text-ink aria-checked:bg-panel-2 aria-checked:font-medium aria-checked:text-ink aria-checked:ring-1 aria-checked:ring-seam-strong aria-checked:ring-inset"
          >
            {optionLabel(option)}
          </button>
        ))}
      </div>
    </div>
  );
}
