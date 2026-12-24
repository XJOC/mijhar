import { Icon } from '../../components/icons';

interface FilterFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

/** The column's filter field: it heads the column past the size DESIGN.md names. */
export function FilterField({ label, value, onChange }: FilterFieldProps) {
  return (
    <label className="mb-2 flex h-control items-center gap-2 rounded-sm border border-seam-strong bg-panel ps-2.5 pe-2 text-muted focus-within:border-accent max-phone:h-10">
      <Icon name="search" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        placeholder={label}
        className="min-w-0 flex-1 bg-transparent text-control text-ink outline-none placeholder:text-muted"
      />
    </label>
  );
}
