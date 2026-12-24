import type { KeyboardEvent, Ref } from 'react';

import { Icon } from '../../components/icons';
import { plural, t } from '../../i18n';
import { formatNumber } from './charts/format';
import { VALUE_LIST_LIMIT } from './valueList';
import { VISIBLE_ROWS, type ListRow } from './listRows';
import { markParts } from './valueSearch';

/** The label with the matched letters at weight 600: weight marks a match, not colour. */
function MarkedLabel({ row }: { row: ListRow }) {
  return (
    <span className="min-w-0 truncate">
      {markParts(row.label, row.marks).map((part, index) =>
        part.hit ? (
          <b key={index} className="font-semibold text-ink">
            {part.text}
          </b>
        ) : (
          part.text
        ),
      )}
    </span>
  );
}

function Box({ checked }: { checked: boolean }) {
  return (
    <span
      className={`grid size-4 shrink-0 place-items-center rounded-xs border transition-colors duration-150 ease-standard ${checked ? 'border-accent bg-accent text-on-accent' : 'border-seam-strong bg-bg'}`}
    >
      <Icon name="check" size={14} strokeWidth={3} className={checked ? '' : 'invisible'} />
    </span>
  );
}

interface OptionRowProps {
  id: string;
  row: ListRow;
  multiple: boolean;
  selected: boolean;
  active: boolean;
  onPick: () => void;
}

// A single choice shows its pick with the accent wash and a check at the end, as the period presets do.
const ROW =
  'flex min-h-field cursor-pointer items-center gap-2.5 rounded-sm ps-2 pe-2.5 text-control text-ink-2 aria-selected:text-ink data-[active=true]:bg-panel-2 data-[active=true]:shadow-[inset_0_0_0_1px_var(--color-accent)] max-phone:min-h-12';

export function OptionRow({ id, row, multiple, selected, active, onPick }: OptionRowProps) {
  const wash = !multiple && selected ? 'bg-accent-wash font-medium' : '';
  return (
    // The combobox owns the keyboard and keeps focus; the row is only a pointer target.
    <div
      role="option"
      id={id}
      aria-selected={selected}
      data-active={active}
      onClick={onPick}
      className={`${ROW} ${wash} ${row.all === true ? 'text-ink' : ''}`}
    >
      {multiple && <Box checked={selected} />}
      <MarkedLabel row={row} />
      {!multiple && <Icon name="check" className={`ms-auto text-accent-text ${selected ? '' : 'invisible'}`} />}
    </div>
  );
}

interface SearchBoxProps {
  value: string;
  linked?: boolean;
  onChange: (value: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  placeholder: string;
  listId: string;
  activeId: string | undefined;
  disabled?: boolean;
  inputRef: Ref<HTMLInputElement>;
}

export function SearchBox({ value, linked, onChange, onKeyDown, placeholder, listId, activeId, disabled = false, inputRef }: SearchBoxProps) {
  // Let the linked input set the touch target so the label's border sits outside it.
  const frame = linked ? '' : 'h-9.5 max-phone:h-11';
  return (
    <label className={`mx-2 mt-2 mb-1.5 flex shrink-0 items-center gap-2 rounded-md border border-seam-strong bg-panel ps-2.5 pe-2 text-muted transition-colors duration-150 ease-standard focus-within:border-accent max-phone:mx-3 ${frame}`}>
      <Icon name="search" />
      <input
        ref={inputRef}
        role="combobox"
        aria-expanded="true"
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={activeId}
        aria-label={placeholder}
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        className={`${linked ? 'min-h-11' : 'h-full'} min-w-0 flex-1 bg-transparent text-control text-ink outline-none placeholder:text-muted disabled:cursor-default`}
      />
    </label>
  );
}

interface RowListProps {
  id: string;
  label: string;
  multiple: boolean;
  rows: readonly ListRow[];
  total: number;
  isSelected: (row: ListRow) => boolean;
  activeIndex: number;
  /** Set when the list has no search box and takes the keyboard itself. */
  keyboard?: { onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void; ref: Ref<HTMLDivElement> };
  onPick: (index: number) => void;
}

/** The rows, and under a cut list the line that sends the viewer to the search. */
export function RowList({ id, label, multiple, rows, total, isSelected, activeIndex, keyboard, onPick }: RowListProps) {
  const activeId = activeIndex >= 0 ? `${id}-${String(activeIndex)}` : undefined;
  return (
    <div
      id={id}
      role="listbox"
      aria-label={label}
      aria-multiselectable={multiple}
      aria-activedescendant={keyboard === undefined ? undefined : activeId}
      tabIndex={keyboard === undefined ? undefined : 0}
      ref={keyboard?.ref}
      onKeyDown={keyboard?.onKeyDown}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5 outline-none focus-visible:outline-none max-phone:px-2 max-phone:py-1"
    >
      {rows.map((row, index) => (
        <OptionRow
          key={row.all === true ? 'all' : `value:${row.value}`}
          id={`${id}-${String(index)}`}
          row={row}
          multiple={multiple}
          selected={isSelected(row)}
          active={index === activeIndex}
          onPick={() => onPick(index)}
        />
      ))}
      {total > VISIBLE_ROWS && (
        <p className="px-2 pt-2 pb-1 text-label text-muted text-pretty">
          {t('valuelist.more')
            .replace('{shown}', formatNumber(VISIBLE_ROWS))
            .replace('{total}', formatNumber(total))}
        </p>
      )}
    </div>
  );
}

/** What the footer says of the list's size: "38 قيمة", or the cut that the server made. */
export function countPhrase(count: number, truncated: boolean): string {
  return truncated
    ? t('valuelist.footer_cut').replace('{count}', formatNumber(Math.min(count, VALUE_LIST_LIMIT)))
    : plural('filters.picked', count, formatNumber(count));
}
