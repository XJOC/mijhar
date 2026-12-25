import { useId, type ReactNode } from 'react';

import { Icon } from '../../components/icons';
import { inputClass } from '../../components/form';
import { t } from '../../i18n';

/** A search field over a list. */
export function SearchField({ value, onChange, label }: { value: string; onChange: (text: string) => void; label: string }) {
  return (
    <label className="mx-3 mb-1.5 flex h-field shrink-0 items-center gap-2 rounded-md border border-seam-strong bg-panel px-3 hover:border-muted focus-within:border-accent">
      <Icon name="search" size={18} className="text-muted" />
      <input
        data-search
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        placeholder={label}
        dir="auto"
        spellCheck={false}
        className="min-w-0 flex-1 bg-transparent text-control text-ink outline-none placeholder:text-muted"
      />
    </label>
  );
}

/** A heading over a group of options: 13px muted. */
export function GroupHeading({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-baseline gap-x-2 px-3 pt-1.5 pb-1 text-label text-muted">{children}</div>;
}

interface OptionProps {
  onPick: () => void;
  children: ReactNode;
  /** Nested under a heading, such as the columns of a related table. */
  indent?: boolean;
  checked?: boolean;
}

// 40px, 44 on phones.
export const OPTION =
  'flex min-h-10 w-full min-w-0 items-center gap-2.5 py-1 pe-3 text-start text-control transition-colors duration-150 ease-standard hover:bg-panel-2 focus-visible:bg-panel-2 focus-visible:outline-offset-[-2px] aria-checked:bg-accent-wash max-phone:min-h-11';

/** A row that picks one thing. */
export function OptionRow({ onPick, children, indent = false, checked }: OptionProps) {
  return (
    <button
      type="button"
      data-option
      role={checked === undefined ? undefined : 'radio'}
      aria-checked={checked}
      onClick={onPick}
      className={`${OPTION} ${indent ? 'ps-9' : 'ps-3'}`}
    >
      {children}
    </button>
  );
}

/** A labelled field in an editor. */
export function Field({ label, children, hint }: { label: string; children: (id: string) => ReactNode; hint?: ReactNode }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5 px-3 py-1.5">
      <label htmlFor={id} className="text-label wrap-anywhere text-muted">
        {label}
      </label>
      {children(id)}
      {hint !== undefined && <p className="text-label text-muted text-pretty">{hint}</p>}
    </div>
  );
}

// The editor's text field: the shared control, in mono and left to right for names and values.
export const MONO_INPUT = `${inputClass} font-mono text-code`;
export const FIGURE_INPUT = `${inputClass} font-figure text-figure`;
export const SELECT_CLASS = `${inputClass} pe-8`;

interface SegmentOption<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
}

/** A segmented control that fills the width of its panel. */
export function FullSegmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly SegmentOption<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="mx-3 my-1 flex gap-0.5 rounded-md border border-seam bg-bg p-0.75">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          disabled={option.disabled}
          onClick={() => onChange(option.value)}
          className="h-option flex-1 rounded-sm px-2.5 text-label text-muted transition-colors duration-150 ease-standard hover:text-ink disabled:opacity-50 aria-pressed:bg-panel-2 aria-pressed:font-medium aria-pressed:text-ink aria-pressed:shadow-[inset_0_0_0_1px_var(--color-seam-strong)] max-phone:h-field"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** One radio with a title and an explanation under it. */
export function RadioRow({
  name,
  checked,
  onChange,
  title,
  note,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  title: ReactNode;
  note?: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 px-3 py-1.5 text-label hover:bg-panel-2 max-phone:min-h-11">
      <input type="radio" name={name} checked={checked} onChange={onChange} className="mt-1 size-4 accent-accent" />
      <span className="min-w-0">
        {title}
        {note !== undefined && <span className="block text-label text-muted text-pretty">{note}</span>}
      </span>
    </label>
  );
}

/** A line under a field in the coral colour. */
export function FieldError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="px-3 text-label text-down text-pretty">
      {children}
    </p>
  );
}

export function NoMatches() {
  return <p className="px-3 py-2 text-label text-muted">{t('builder.no_matches')}</p>;
}

/** A field that picks one raw name from a list: left to right, in mono. */
export function NameSelect({ label, value, names, placeholder, onChange }: { label: string; placeholder?: string; value: string; names: readonly string[]; onChange: (name: string) => void }) {
  return (
    <Field label={label}>
      {(id) => (
        <span className="relative flex min-h-field items-center gap-2 rounded-md border border-seam-strong bg-panel px-2.5 py-1 hover:border-muted focus-within:border-accent max-phone:min-h-11">
          {/* Native selects clip long identifiers. Mirror the value so it can wrap without hiding the arrow. */}
          <span aria-hidden="true" className="min-w-0 flex-1 font-mono text-code wrap-anywhere">
            {value ? <bdi dir="ltr">{value}</bdi> : <span className="font-ui text-control text-muted">{placeholder}</span>}
          </span>
          <Icon name="chevronDown" size={18} className="text-ink-2" />
          <select id={id} value={value} onChange={(event) => onChange(event.target.value)} dir="ltr"
            className="absolute inset-0 h-full w-full cursor-pointer bg-panel font-mono text-ink opacity-0">
            {placeholder && <option value="" disabled>{placeholder}</option>}
            {names.map((name) => <option key={name}>{name}</option>)}
          </select>
        </span>
      )}
    </Field>
  );
}
