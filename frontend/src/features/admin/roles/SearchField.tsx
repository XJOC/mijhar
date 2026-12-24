import { Icon } from '../../../components/icons';

/** The filter box over a folder tree. */
export function SearchField({ label, placeholder, value, onChange, className = '' }: { label: string; placeholder: string; value: string; onChange: (value: string) => void; className?: string }) {
  return (
    <label className={`flex h-field items-center gap-2 rounded-md border border-seam-strong bg-panel px-2.5 text-muted focus-within:border-accent max-phone:h-11 ${className}`}>
      <Icon name="search" size={16} className="@max-[260px]/editor:hidden" />
      <input type="search" value={value} aria-label={label} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} className="min-w-0 flex-1 bg-transparent text-control text-ink outline-none placeholder:text-muted @max-[260px]/editor:placeholder:text-transparent" />
    </label>
  );
}
