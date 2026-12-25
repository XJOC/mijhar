import { useState } from 'react';

import type { ArrangedWidget } from '../../../api/types';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { Checkbox } from '../../../components/form';
import { t } from '../../../i18n';
import { number, selection, type Label, type Plan, type Review } from './layouts';
import { ManualMatches } from './ManualMatches';
import { replaceReview } from './manual';

function size(card: Label | ArrangedWidget) {
  const place = card.col === null || card.row === null ? t('layouts.auto')
    : `${t('layouts.column')} ${number(card.col)} · ${t('layouts.row')} ${number(card.row)}`;
  return <>{place} · <bdi dir="ltr">{number(card.width)} × {number(card.height)}</bdi></>;
}

function Grid({ widgets, labels }: { widgets: ArrangedWidget[]; labels: Map<number, Label> }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="grid max-h-64 grid-cols-24 auto-rows-9 gap-0.5 overflow-auto rounded-md border border-seam bg-panel-2 p-1" aria-hidden>
        {widgets.map((card) => (
          <div
            key={card.id}
            className="flex min-w-0 items-center justify-center rounded-sm border border-accent bg-accent-wash px-1 text-label"
            style={{ gridColumn: `${String(card.col)} / span ${String(card.width)}`, gridRow: `${String(card.row)} / span ${String(card.height)}` }}
          >
            <span className="truncate">{labels.get(card.id)?.name}</span>
          </div>
        ))}
      </div>
      <ul className="divide-y divide-seam">
        {widgets.map((card) => {
          const old = labels.get(card.id);
          return (
            <li key={card.id} className="grid gap-1 py-2 text-label phone:grid-cols-3">
              <span className="wrap-anywhere font-medium">{old?.name}</span>
              {old && <span className="text-muted">{t('layouts.before')} · {size(old)}</span>}
              <span className="text-accent-text">{t('layouts.after')} · {size(card)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function partial({ coverage }: Review) {
  return coverage.source_only.length > 0 || coverage.local_only.length > 0;
}

function Counts({ coverage }: Pick<Review, 'coverage'>) {
  return (
    <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-label text-muted">
      <span>{t('layouts.matched')} · {number(coverage.matched)}</span>
      {coverage.source_only.length > 0 && <span>{t('layouts.source_only')} · {number(coverage.source_only.length)}</span>}
      {coverage.local_only.length > 0 && <span>{t('layouts.local_only')} · {number(coverage.local_only.length)}</span>}
    </span>
  );
}

function Omissions({ item, names }: { item: Review; names: Map<number, string> }) {
  return (['source_only', 'local_only'] as const).map((group) => {
    const cards = item.coverage[group];
    if (!cards.length) return null;
    return (
      <div key={group} className="mt-3 rounded-md bg-panel-2 p-3 text-label">
        <h4 className="font-semibold">{t(`layouts.${group}`)}</h4>
        <ul className="mt-1 max-h-64 list-inside list-disc overflow-auto">
          {cards.map((card, index) => (
            <li key={index} className="wrap-anywhere">
              {card.tab_id !== null && <><bdi>{names.get(card.tab_id)}</bdi> · </>}
              <bdi>{card.name ?? t('layouts.unnamed')}</bdi>
            </li>
          ))}
        </ul>
      </div>
    );
  });
}

function Details({ item }: { item: Review }) {
  const [open, setOpen] = useState(false);
  const labels = open ? new Map(item.labels.map((label) => [label.id, label])) : null;
  const names = open ? new Map(item.tab_names) : null;
  return (
    <details className="min-w-0 flex-1" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="min-h-control cursor-pointer py-2 wrap-anywhere text-control font-medium hover:text-accent-text">
        {item.title}
        {partial(item) && <Counts coverage={item.coverage} />}
      </summary>
      {names && partial(item) && <Omissions item={item} names={names} />}
      {labels && item.plan?.tabs.map((tab) => (
        <div key={tab.tab_id ?? 'board'} className="mt-3 flex flex-col gap-2">
          {tab.tab_id !== null && <h4 className="wrap-anywhere text-label font-semibold">{names?.get(tab.tab_id)}</h4>}
          <Grid widgets={tab.widgets} labels={labels} />
        </div>
      ))}
    </details>
  );
}

interface Props {
  items: Review[];
  saving: boolean;
  onApply: (plans: Plan[]) => void;
  onReset: () => void;
}

function isReady(item: Review) {
  return item.status === 'ready' && item.plan !== null;
}

function ReviewRow({ item, checked, disabled, onCheck, onMatch }: {
  item: Review;
  checked: boolean;
  disabled: boolean;
  onCheck: (checked: boolean) => void;
  onMatch: () => void;
}) {
  const ready = isReady(item);
  return (
    <li className="flex min-w-0 flex-wrap items-start justify-between gap-2 py-3 text-control">
      <div className="flex min-w-0 flex-1 basis-48 items-start gap-2">
        {ready && <Checkbox label="" name={item.title} disabled={disabled} checked={checked} onChange={onCheck} />}
        {ready || partial(item) ? <Details item={item} /> : <span className="wrap-anywhere">{item.title}</span>}
      </div>
      {!ready && <span className="wrap-anywhere text-muted">{t(`layouts.${item.status}`)}</span>}
      {item.manual && (
        <Button disabled={disabled} onClick={onMatch} aria-haspopup="dialog" className="max-phone:w-full">
          {t('layouts.manual')}<span className="sr-only"> · {item.title}</span>
        </Button>
      )}
    </li>
  );
}

export function LayoutReview({ items: initial, saving, onApply, onReset }: Props) {
  // The dashboard stays in its row when a manual preview changes its readiness.
  const [items, setItems] = useState(() => [...initial.filter(isReady), ...initial.filter((item) => !isReady(item))]);
  const [editing, setEditing] = useState<Review>();
  const [excluded, setExcluded] = useState<ReadonlySet<number>>(new Set());
  const disabled = saving || editing !== undefined;
  const ready = items.filter(isReady);
  const unchanged = items.filter((item) => item.status === 'unchanged').length;
  const plans = selection(ready, excluded);
  const toggle = (id: number, checked: boolean) => {
    const next = new Set(excluded);
    if (checked) next.delete(id);
    else next.add(id);
    setExcluded(next);
  };
  return (
    <section className="flex min-w-0 flex-col gap-3" aria-busy={saving}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">{t('layouts.review')}</h2>
        <div className="flex flex-wrap gap-2">
          <Button disabled={disabled} onClick={onReset}>{t('layouts.again')}</Button>
          {ready.length > 0 && (
            <Button variant="primary" disabled={disabled || !plans.length} onClick={() => onApply(plans)}>
              {saving ? t('layouts.saving') : t('layouts.apply').replace('{count}', number(plans.length))}
            </Button>
          )}
        </div>
      </div>
      {items.length === 0 ? <EmptyState message={t('layouts.none')} /> : (
        <div role="status" className="flex flex-wrap gap-x-5 gap-y-2 border-y border-seam py-3 text-control">
          <span className="font-medium text-up">{t('layouts.ready')} · {number(ready.length)}</span>
          <span>{t('layouts.unchanged')} · {number(unchanged)}</span>
          <span>{t('layouts.skipped')} · {number(items.length - ready.length - unchanged)}</span>
        </div>
      )}
      {ready.length > 0 && <p className="text-label text-muted">{t('layouts.height')}</p>}
      {ready.length > 1 && (
        <Checkbox label={t('layouts.select')} checked={plans.length === ready.length} disabled={disabled}
          onChange={(all) => setExcluded(new Set(all ? [] : ready.map((item) => item.id)))} />
      )}
      <ul className="divide-y divide-seam">
        {items.map((item) => (
          <ReviewRow key={item.id} item={item} checked={!excluded.has(item.id)} disabled={disabled}
            onCheck={(checked) => toggle(item.id, checked)} onMatch={() => setEditing(item)} />
        ))}
      </ul>
      {editing?.manual && (
        <ManualMatches item={editing} manual={editing.manual} onCancel={() => setEditing(undefined)}
          onReview={(updated, matches) => {
            if (editing.manual) setItems(replaceReview(items, updated, editing.manual, matches));
            setEditing(undefined);
          }} />
      )}
    </section>
  );
}
