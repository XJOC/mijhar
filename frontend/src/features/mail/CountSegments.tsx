import { formatNumber } from '../dashboards/charts/format';

interface CountSegmentsProps<T extends string> {
  label: string;
  options: readonly { id: T; label: string; count: number }[];
  value: T;
  onChange: (value: T) => void;
}

/** A segmented control over a list's filters, each with its count in mono; it spans a phone's width, on two lines where one is too short. */
export function CountSegments<T extends string>({ label, options, value, onChange }: CountSegmentsProps<T>) {
  // Four names do not fit one line of a phone: they stand two by two, so the last is not left alone.
  const pairs = options.length === 4 ? 'max-[430px]:basis-2/5' : '';
  return (
    <div role="group" aria-label={label} className="flex rounded-md border border-seam bg-panel p-0.75 max-phone:w-full max-phone:flex-wrap">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
          className={`${pairs} inline-flex h-option items-center gap-1.5 rounded-sm px-2.5 text-control whitespace-nowrap text-muted transition-colors duration-150 ease-standard hover:text-ink aria-pressed:bg-panel-2 aria-pressed:font-medium aria-pressed:text-ink aria-pressed:ring-1 aria-pressed:ring-seam-strong aria-pressed:ring-inset max-phone:h-field max-phone:flex-1 max-phone:justify-center`}
        >
          {option.label}
          <span className="font-mono text-mono-small">{formatNumber(option.count)}</span>
        </button>
      ))}
    </div>
  );
}
