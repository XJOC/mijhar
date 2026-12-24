import { lazy, Suspense, useCallback, useId, useRef, type KeyboardEvent, type RefObject } from 'react';

import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { fill } from './drill';
import { CHIP, FILTER_PLACE } from './filterChip';
import type { Level } from './linkedFilters';
import type { LinkedFilters } from './useLinkedFilters';
import { useDismiss } from './ValueListFilter';

const LinkedValuePanel = lazy(() => import('./LinkedValuePanel'));

const FIELD = [
  `relative max-w-full ${FILTER_PLACE}`,
  '[&_[role=dialog]_button]:min-h-11 [&_[role=dialog]_button]:min-w-11 [&_[role=dialog]_h2]:wrap-anywhere',
  '[&_[role=listbox]]:focus-visible:outline-2! [&_[role=listbox]]:focus-visible:-outline-offset-2 [&_[role=listbox]]:focus-visible:outline-accent',
  '[&_[role=option]>span]:whitespace-normal [&_[role=option]>span]:wrap-anywhere [&_[role=option]]:min-h-11 max-phone:[&_[role=option]]:min-h-12',
].join(' ');

// The other filters' chip, except that a long name or value wraps: here one filter's value names the other's list.
const LINKED_CHIP = `${CHIP} h-auto! min-h-11 whitespace-normal! py-0.5 max-phone:min-h-13`;

function panelKey(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== 'Tab') return;
  const panel = event.currentTarget.querySelector<HTMLElement>('[role="dialog"]');
  if (!panel || getComputedStyle(panel).position !== 'fixed') return;
  const items = [...panel.querySelectorAll<HTMLElement>('button:enabled, input:enabled, [tabindex="0"]')];
  const current = items.findIndex((item) => item === event.target);
  if (current < 0 || (event.shiftKey ? current === 0 : current === items.length - 1)) {
    event.preventDefault();
    (event.shiftKey ? items.at(-1) : items[0])?.focus();
  }
}

function summary(linked: LinkedFilters, level: Level) {
  const { selection, pair } = linked;
  if (level === 'child' && !selection.parent) return fill(t('filterView.choose'), { parent: pair.parent.label });
  if (selection.level === level) {
    if (selection.problem === 'checking') return t('filterView.checking');
    if (selection.problem === 'unknown') return fill(t('filterView.choose'), { parent: pair.parent.label });
    return <Icon name="warn" size={16} className="text-warn" />;
  }
  return selection[level]?.label ?? t('filters.all');
}

type FieldProps = {
  linked: LinkedFilters;
  level: Level;
  alertId: string;
  chip: RefObject<HTMLButtonElement | null>;
  onParent: () => void;
  onChange: (level: Level, values: string[]) => void;
};

function LinkedField({ linked, level, alertId, chip, onParent, onChange }: FieldProps) {
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const { open, toggle, pair, selection } = linked;
  const disabled = level === 'child' && !selection.parent;
  const active = !disabled && open === level;
  const hasAlert = !active && linked.status.level === level && linked.status.problem !== 'checking';
  const close = useCallback(() => {
    toggle();
    chip.current?.focus();
  }, [chip, toggle]);
  useDismiss(active, close, root, chip);

  return (
    <div ref={root} className={FIELD} onKeyDown={panelKey}>
      <button
        type="button"
        ref={chip}
        aria-haspopup="dialog"
        aria-expanded={active}
        aria-describedby={hasAlert ? alertId : undefined}
        aria-controls={active ? id : undefined}
        disabled={disabled}
        className={`${LINKED_CHIP} w-full max-w-80 text-start enabled:hover:bg-panel-2 disabled:cursor-default aria-expanded:border-accent max-phone:max-w-none`}
        onClick={() => toggle(active ? undefined : level)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            toggle(level);
          }
        }}
      >
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 wrap-anywhere max-phone:flex-col max-phone:items-start">
          <bdi className="max-w-full text-muted max-phone:text-label-small max-phone:leading-tight">{pair[level].label}</bdi>
          <bdi className={`max-w-full ${disabled ? 'text-muted' : 'font-semibold'}`}>{summary(linked, level)}</bdi>
        </span>
        <Icon name="chevronDown" size={16} className="ms-auto text-muted" />
      </button>
      {active && (
        <Suspense fallback={null}>
          <LinkedValuePanel
            key={level === 'child' ? selection.parent?.value : level}
            id={id}
            linked={linked}
            level={level}
            onParent={onParent}
            onClose={close}
            onPick={(values) => {
              chip.current?.focus();
              onChange(level, values);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

function Feedback({ linked, alertId, onSkip }: { linked: LinkedFilters; alertId: string; onSkip: () => void }) {
  const { status, pair, batch } = linked;
  const { problem, level } = status;
  const names = { parent: pair.parent.label, child: pair.child.label };
  const checking = problem === 'checking';
  const inPanel = linked.open === level && (problem === 'cut' || problem === 'failed');
  const alert = !checking && !inPanel && (problem !== undefined || batch.failed);
  const error = () => {
    if (batch.failed) return t('filterView.expired');
    if (problem === 'unknown') return fill(t('filterView.unknown'), names);
    if (problem === 'cut') return t('filterView.cut');
    return fill(t('filterView.failed'), { name: pair[level ?? 'parent'].label });
  };
  return (
    <>
      <p role="status" className="order-last basis-full text-control text-ink-2 wrap-anywhere empty:absolute">
        {checking || batch.checking ? t('filterView.checking') : linked.removed ? fill(t('filterView.removed'), names) : ''}
      </p>
      {alert && (
        <div className="order-last flex basis-full flex-wrap items-center gap-2 text-control wrap-anywhere">
          <p id={alertId} role="alert" className="text-down">{error()}</p>
          {problem !== 'unknown' && (
            <Button className="min-h-11" onClick={batch.failed ? batch.retry : () => linked.retry(level ?? 'parent')}>
              {t('action.retry')}
            </Button>
          )}
          {level === 'child' && <Button className="min-h-11 h-auto! whitespace-normal! wrap-anywhere py-2" onClick={onSkip}>{fill(t('filterView.skip'), names)}</Button>}
        </div>
      )}
    </>
  );
}

export function LinkedFields({ linked }: { linked: LinkedFilters }) {
  const alertId = useId();
  const parent = useRef<HTMLButtonElement>(null);
  const child = useRef<HTMLButtonElement>(null);
  const { pair, draft, input } = linked;
  function onChange(level: Level, values: string[]) {
    if (linked.selection[level]?.value === values[0] && !linked.selection.level) {
      linked.toggle();
      return;
    }
    const next = { ...(draft ?? input), [pair[level].name]: values };
    if (draft) linked.change(next);
    else linked.apply(next);
  }
  function onParent() {
    linked.toggle();
    parent.current?.focus();
  }
  return (
    <>
      <LinkedField linked={linked} alertId={alertId} level="parent" chip={parent} onParent={onParent} onChange={onChange} />
      <LinkedField linked={linked} alertId={alertId} level="child" chip={child} onParent={onParent} onChange={onChange} />
      <Feedback linked={linked} alertId={alertId} onSkip={() => onChange('child', [])} />
    </>
  );
}
