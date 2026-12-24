import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type Ref } from 'react';

import type { DashboardFilter } from '../../api/types';
import { Icon } from '../../components/icons';
import { plural, t } from '../../i18n';
import { joinList } from '../../i18n/list';
import { formatNumber } from './charts/format';
import { useSubjectText } from '../questions/words';
import { ChipWords } from './ChipWords';
import { CHIP_VALUE, FILTER_CHIP, FILTER_PLACE } from './filterChip';
import { useFilterValues, wantsValues, type FilterOwner } from './useFilterValues';
import { goneValues, chipSummary, type ChipSummary } from './valueSelection';

// The panel and its search are fetched when a viewer first opens a list filter.
const ValueListPanel = lazy(() => import('./ValueListPanel').then((module) => ({ default: module.ValueListPanel })));

interface ValueListFilterProps {
  owner: FilterOwner;
  filter: DashboardFilter;
  /** The values applied to the cards, from the link. */
  value: string[];
  onApply: (values: string[]) => void;
}

function SummaryText({ summary }: { summary: ChipSummary }) {
  switch (summary.kind) {
    case 'all':
      return t('filters.all');
    case 'one':
      return summary.mono ? <span className="font-mono text-code">{summary.text}</span> : summary.text;
    case 'two':
      return joinList([summary.first, summary.second]);
    case 'count':
      return plural('filters.picked', summary.count, formatNumber(summary.count));
  }
}

/**
 * Pointer-down outside the chip and its panel, or Escape, closes the panel
 * without applying; Escape also returns focus to the chip.
 */
export function useDismiss(open: boolean, close: () => void, root: { current: HTMLDivElement | null }, chip: { current: HTMLButtonElement | null }) {
  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
        chip.current?.focus();
      }
    };
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && root.current?.contains(event.target) !== true) {
        close();
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open, close, root, chip]);
}

interface ChipButtonProps {
  chipRef: Ref<HTMLButtonElement>;
  label: string;
  summary: ChipSummary;
  /** The link holds a value the list no longer has. */
  warn: boolean;
  open: boolean;
  panelId: string;
  onToggle: () => void;
  onKeyDown: (event: KeyboardEvent) => void;
}

/** The Filter select chip: the muted name, the value, a muted chevron; it takes the accent border while open. */
function ChipButton({ chipRef, label, summary, warn, open, panelId, onToggle, onKeyDown }: ChipButtonProps) {
  return (
    <button
      ref={chipRef}
      type="button"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      onClick={onToggle}
      onKeyDown={onKeyDown}
      className={`${FILTER_CHIP} w-full max-w-80 text-start hover:bg-panel-2 aria-expanded:border-accent max-phone:max-w-none`}
    >
      <ChipWords name={label}>
        <span className={CHIP_VALUE}>
          <SummaryText summary={summary} />
        </span>
      </ChipWords>
      {warn && <Icon name="warn" size={16} role="img" aria-label={t('valuelist.gone_chip')} aria-hidden={undefined} className="text-warn" />}
      <Icon name="chevronDown" size={16} className="ms-auto text-muted" />
    </button>
  );
}

/** Under the bar: the link holds values the list no longer has, and they still run. */
function GoneNote({ name, values, onDrop }: { name: string; values: readonly string[]; onDrop: () => void }) {
  const words = useSubjectText();
  const [only] = values;
  return (
    <p role="status" className="order-last flex basis-full flex-wrap items-center gap-x-2.5 gap-y-1 text-label text-ink-2">
      <Icon name="warn" className="self-start text-warn max-phone:mt-1" />
      <span className="min-w-0 flex-1">
        {values.length === 1 && only !== undefined ? (
          <>
            {t('valuelist.gone_one')} <code dir="ltr" className="font-mono text-mono-small text-warn">{only}</code>
          </>
        ) : (
          plural('filters.picked', values.length, formatNumber(values.length))
        )}{' '}
        {words('valuelist.gone_after').replace('{name}', name)}
      </span>
      <button type="button" onClick={onDrop} className="text-accent-text underline-offset-3 hover:underline">
        {t('valuelist.gone_drop')}
      </button>
    </p>
  );
}

/**
 * A filter whose values come from a query: a chip that opens a searchable
 * list. The list is asked for when the chip is opened, or at once when the
 * link holds a value, so the chip can show its label; a filter with no value
 * asks for nothing until opened. The chip reads labels and the "gone" mark
 * from the cache.
 */
export function ValueListFilter({ owner, filter, value, onApply }: ValueListFilterProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const chip = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const query = useFilterValues(owner, filter.name, wantsValues(open, value));
  const read = query.isSuccess ? query.data : undefined;
  const list = read?.ok === true ? read.list : undefined;
  const gone = list === undefined ? [] : goneValues(value, list.options, list.truncated);
  const summary = chipSummary(value, (item) => list?.options.find((option) => option.value === item)?.label);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, root, chip);

  function applyAndClose(values: string[]) {
    onApply(values);
    setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' && !open) {
      event.preventDefault();
      setOpen(true);
    }
  }

  return (
    <>
      <div ref={root} className={`relative ${FILTER_PLACE}`}>
        <ChipButton
          chipRef={chip}
          label={filter.label}
          summary={summary}
          warn={gone.length > 0}
          open={open}
          panelId={panelId}
          onToggle={() => setOpen(!open)}
          onKeyDown={onKeyDown}
        />
        {open && (
          <Suspense fallback={null}>
            <ValueListPanel
              id={panelId}
              filter={filter}
              applied={value}
              query={query}
              // Whoever is sent the query may change it: the admin, and who builds here on its database.
              setupFor={filter.values_query?.sql === undefined ? null : owner}
              onApply={applyAndClose}
              onClose={close}
            />
          </Suspense>
        )}
      </div>
      {gone.length > 0 && (
        <GoneNote name={filter.label} values={gone} onDrop={() => onApply(value.filter((item) => !gone.includes(item)))} />
      )}
    </>
  );
}
