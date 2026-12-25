import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';

import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { FLOATING } from '../../components/menu';
import { t, type MessageKey } from '../../i18n';
import { ChipWords } from './ChipWords';
import { CHIP_VALUE, FILTER_CHIP, FILTER_PLACE } from './filterChip';
import { describePeriod, formatSpan, PRESETS, readPeriod, resolveDate, type PeriodState } from './period';

interface PeriodChipProps {
  /** The two applied values, as the link holds them (relative for a preset). */
  from: string | undefined;
  to: string | undefined;
  /** Applies at once: relative words for a preset, plain dates for a custom period, two blanks for all time. */
  onApply: (from: string, to: string) => void;
}

/** The rule of the two custom dates: both given, and the start not after the end. */
export function checkDates(from: string, to: string): MessageKey | null {
  if (from === '' || to === '') {
    return 'period.missing';
  }
  return from > to ? 'period.reversed' : null;
}

const ROW =
  'flex w-full flex-col items-start rounded-sm px-2.5 py-1.75 text-start text-control text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink aria-checked:bg-accent-wash aria-checked:font-medium aria-checked:text-ink max-phone:min-h-12 max-phone:justify-center';
const DATE_INPUT =
  'h-field w-full rounded-md border border-seam-strong bg-panel px-2.5 font-figure text-figure text-ink focus:border-accent focus:outline-none';

function PresetRows({ state, today, onPick }: { state: PeriodState; today: Date; onPick: (index: number) => void }) {
  const rows = useRef<(HTMLButtonElement | null)[]>([]);
  // Arrow keys walk the radio group; the first row is tabbable only when none is checked.
  function move(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    const at = rows.current.findIndex((row) => row === document.activeElement);
    if (step !== 0 && at !== -1) {
      event.preventDefault();
      rows.current[(at + step + PRESETS.length + 1) % (PRESETS.length + 1)]?.focus();
    }
  }
  const checkedId = state.kind === 'preset' ? state.preset.id : state.kind === 'all' ? 'all' : null;
  return (
    <div role="radiogroup" aria-label={t('period.presets')} onKeyDown={move} className="flex flex-col gap-0.5 border-e border-seam p-1.5 max-phone:border-e-0 max-phone:border-b">
      {PRESETS.map((preset, index) => {
        const start = resolveDate(preset.from, today);
        const end = resolveDate(preset.to, today);
        return (
          <button
            key={preset.id}
            ref={(node) => {
              rows.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={checkedId === preset.id}
            onClick={() => onPick(index)}
            className={ROW}
          >
            {t(preset.label)}
            {start !== null && end !== null && <small className="text-label-small font-normal text-muted">{formatSpan(start, end)}</small>}
          </button>
        );
      })}
      <button
        ref={(node) => {
          rows.current[PRESETS.length] = node;
        }}
        type="button"
        role="radio"
        aria-checked={checkedId === 'all'}
        onClick={() => onPick(PRESETS.length)}
        className={ROW}
      >
        {t('period.all_time')}
      </button>
    </div>
  );
}

function CustomDates({ state, today, onApply }: { state: PeriodState; today: Date; onApply: (from: string, to: string) => void }) {
  const ids = [useId(), useId(), useId()];
  const shown = state.kind === 'all' ? ['', ''] : state.kind === 'preset' ? [state.preset.from, state.preset.to] : [state.from, state.to];
  const [from, setFrom] = useState(resolveDate(shown[0] ?? '', today) ?? '');
  const [to, setTo] = useState(resolveDate(shown[1] ?? '', today) ?? '');
  const problem = checkDates(from, to);
  function submit() {
    if (problem === null) {
      onApply(from, to);
    }
  }
  const field = (id: string, label: string, value: string, set: (next: string) => void) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-label text-muted">
        {label}
      </label>
      <input
        id={id}
        type="date"
        dir="ltr"
        value={value}
        onChange={(event) => set(event.target.value)}
        onKeyDown={(event) => {
          // Not the filter bar's form: the two dates apply on their own.
          if (event.key === 'Enter') {
            event.preventDefault();
            submit();
          }
        }}
        className={DATE_INPUT}
      />
    </div>
  );
  return (
    <div className="flex flex-col gap-1.5 px-3.5 py-3">
      <div className="grid grid-cols-1 gap-2 max-phone:grid-cols-2">
        {field(ids[0] ?? '', t('period.from'), from, setFrom)}
        {field(ids[1] ?? '', t('period.to'), to, setTo)}
      </div>
      {/* The line keeps its height so the button does not jump when the rule breaks. Dates not picked yet are no mistake. */}
      <span id={ids[2]} role="status" className={`min-h-5 text-label ${problem === 'period.missing' ? 'text-muted' : 'text-down'}`}>
        {problem === null ? '' : t(problem)}
      </span>
      <Button variant="primary" disabled={problem !== null} onClick={submit} className="self-start max-phone:h-10 max-phone:self-stretch">
        {t('period.apply')}
      </Button>
    </div>
  );
}

/** Closes the panel on Escape (returning focus to the chip) and on a press outside the chip and its panel. */
function useDismiss(open: boolean, close: () => void, root: RefObject<HTMLDivElement | null>, button: RefObject<HTMLButtonElement | null>) {
  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
        button.current?.focus();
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
  }, [open, close, root, button]);
}

interface PanelProps {
  id: string;
  state: PeriodState;
  today: Date;
  onClose: () => void;
  onApply: (from: string, to: string) => void;
}

function PeriodPanel({ id, state, today, onClose, onApply }: PanelProps) {
  function pick(index: number) {
    const preset = PRESETS[index];
    onApply(preset?.from ?? '', preset?.to ?? '');
  }
  return (
    <>
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0 z-30 hidden bg-bg/60 max-phone:block" />
      <div
        id={id}
        role="dialog"
        aria-label={t('period.label')}
        className={`absolute start-0 top-full z-30 mt-1 w-130 max-w-[calc(100vw-2rem)] ${FLOATING} max-phone:fixed max-phone:inset-x-0 max-phone:top-auto max-phone:bottom-0 max-phone:mt-0 max-phone:max-h-[86vh] max-phone:w-auto max-phone:max-w-none max-phone:overflow-y-auto max-phone:rounded-b-none max-phone:rounded-t-sheet max-phone:border-b-0 max-phone:pb-3`}
      >
        <div aria-hidden="true" className="mx-auto mt-2 mb-1.5 hidden h-1 w-9 rounded-hair bg-seam-strong max-phone:block" />
        <div className="grid grid-cols-[200px_minmax(0,1fr)] max-phone:grid-cols-1">
          <PresetRows state={state} today={today} onPick={pick} />
          <CustomDates state={state} today={today} onApply={onApply} />
        </div>
        {state.kind !== 'all' && (
          <p className="border-t border-seam px-3.5 pt-2.5 pb-3 text-label text-muted">
            {state.kind === 'preset' ? t('period.link_moves').replace('{name}', t(state.preset.label)) : t('period.link_fixed')}
          </p>
        )}
      </div>
    </>
  );
}

/**
 * The Period chip (docs/design/find.md, "Period filter"): the muted word,
 * the name of the period and its dates, opening a panel of ready-made
 * periods beside two date fields. A ready-made period applies at once. On a
 * phone the panel is a sheet from the bottom.
 */
export function PeriodChip({ from, to, onApply }: PeriodChipProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, root, button);
  const today = new Date();
  const state = readPeriod(from, to);
  const { name, dates } = describePeriod(state, today);

  return (
    // Two dates picked by hand are longer than half a phone's row.
    <div ref={root} className={`relative ${state.kind === 'custom' ? 'max-phone:w-full' : FILTER_PLACE}`}>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
        className={`${FILTER_CHIP} w-full text-start hover:bg-panel-2 aria-expanded:border-accent`}
      >
        <ChipWords name={t('period.label')}>
          <span className={CHIP_VALUE}>{name}</span>
          {dates !== '' && <span className="truncate text-muted max-phone:hidden">{dates}</span>}
        </ChipWords>
        <Icon name="chevronDown" size={16} className="ms-auto text-muted" />
      </button>
      {open && (
        <PeriodPanel
          id={panelId}
          state={state}
          today={today}
          onClose={close}
          onApply={(nextFrom, nextTo) => {
            close();
            onApply(nextFrom, nextTo);
            button.current?.focus();
          }}
        />
      )}
    </div>
  );
}
