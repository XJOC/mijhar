import type { LogGroup } from '../../../api/queryLog';
import { Icon } from '../../../components/icons';
import { t, type MessageKey } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { formatNumber } from '../../dashboards/charts/format';
import type { CardSort } from './cardsOrder';
import { CARD_COLUMNS, GroupRow } from './GroupRow';
import { HEAD, HEAD_CELL, moveRowFocus, SORT_BUTTON } from './listRows';
import { Figures } from './marks';
import { useCardPath } from './useCardPath';

// The server sends no more than this many groups, and does not say when it cut them.
const GROUP_LIMIT = 500;

interface CardsTableProps {
  attention: readonly LogGroup[];
  others: readonly LogGroup[];
  /** Groups the server sent, before the status filter hid any. */
  received: number;
  selected: string | null;
  sort: CardSort | null;
  /** What "nothing needs attention" covers: the period, or the filters. */
  scope: string;
  statusFiltered: boolean;
  now: Date;
  onSort: (by: CardSort['by']) => void;
  onOpen: (key: string) => void;
  /** The arrows landed on a row. */
  onMove: (key: string) => void;
  onPickRun: (key: string, runId: number) => void;
}

function SortHeader({ by, label, sort, onSort }: { by: CardSort['by']; label: MessageKey; sort: CardSort | null; onSort: (by: CardSort['by']) => void }) {
  const state = sort?.by === by ? (sort.ascending ? 'ascending' : 'descending') : 'none';
  return (
    <span role="columnheader" aria-sort={state} className={`${HEAD_CELL} flex justify-end`}>
      <button type="button" onClick={() => onSort(by)} className={SORT_BUTTON}>
        {t(label)}
        <Icon name="chevronDown" size={12} className={`text-muted ${state === 'none' ? 'opacity-45' : state === 'ascending' ? 'rotate-180' : ''}`} />
      </button>
    </span>
  );
}

function Heading({ title, count, hint }: { title: string; count: number; hint?: string | undefined }) {
  return (
    <div role="row" className="flex min-h-9 items-center border-b border-seam bg-group-row ps-3 pe-4 text-label">
      <div role="gridcell" aria-colspan={5} className="flex min-w-0 flex-1 items-center gap-2 @max-[640px]:flex-wrap @max-[640px]:gap-y-0 @max-[640px]:py-1.5">
        <span className="font-semibold">{title}</span>
        <span className="font-mono text-mono-small text-muted">{formatNumber(count)}</span>
        {hint !== undefined && <span className="ms-auto truncate text-label-small text-muted @max-[640px]:ms-0 @max-[640px]:basis-full @max-[640px]:whitespace-normal">{hint}</span>}
      </div>
    </div>
  );
}

function Calm({ scope }: { scope: string }) {
  return (
    <div role="row" className="border-b border-grid px-4 py-3.5 text-control text-ink-2">
      <div role="gridcell" aria-colspan={5} className="flex items-start gap-2.5">
        <Icon name="check" className="mt-1 text-up" />
        <span className="text-pretty">
          <span className="block font-semibold text-ink">
            <Figures text={fill(t('querylog.calm_title'), { scope })} />
          </span>
          {t('querylog.calm_text')}
        </span>
      </div>
    </div>
  );
}

function Head({ sort, onSort }: { sort: CardSort | null; onSort: (by: CardSort['by']) => void }) {
  return (
    <div role="row" className={`${HEAD} ${CARD_COLUMNS}`}>
      {(['querylog.col.card', 'querylog.col.state', 'querylog.col.strip'] as const).map((label) => (
        <span key={label} role="columnheader" className={HEAD_CELL}>
          {t(label)}
        </span>
      ))}
      <SortHeader by="runs" label="querylog.col.runs" sort={sort} onSort={onSort} />
      <SortHeader by="duration" label="querylog.col.duration" sort={sort} onSort={onSort} />
    </div>
  );
}

export function CardsTable({ attention, others, received, selected, sort, scope, statusFiltered, now, onSort, onOpen, onMove, onPickRun }: CardsTableProps) {
  const cardPath = useCardPath();
  const first = attention[0]?.key ?? others[0]?.key;
  const tabbable = [...attention, ...others].some((group) => group.key === selected) ? selected : first;
  const rows = (groups: readonly LogGroup[]) =>
    groups.map((group) => (
      <GroupRow
        key={group.key}
        group={group}
        path={group.card === null ? group.project.name : cardPath(group.card)}
        selected={group.key === selected}
        tabbable={group.key === tabbable}
        now={now}
        onOpen={onOpen}
        onPickRun={onPickRun}
      />
    ));
  const walk = (key: string | undefined) => key !== undefined && onMove(key);
  return (
    <>
      <div
        role="grid"
        aria-label={t('querylog.cards_label')}
        aria-readonly="true"
        onKeyDown={(event) => {
          const row = moveRowFocus(event);
          if (row !== null) {
            walk([...attention, ...others][[...event.currentTarget.querySelectorAll('[data-row]')].indexOf(row)]?.key);
          }
        }}
      >
        <Head sort={sort} onSort={onSort} />
        <div role="rowgroup">
          <Heading title={t('querylog.attention_group')} count={attention.length} hint={attention.length > 1 && sort === null ? t('querylog.attention_order') : undefined} />
          {attention.length > 0 ? rows(attention) : <Calm scope={scope} />}
        </div>
        {others.length > 0 && (
          <div role="rowgroup">
            <Heading title={t(statusFiltered ? 'querylog.other_group' : 'querylog.ok_group')} count={others.length} hint={sort === null ? t('querylog.busiest') : undefined} />
            {rows(others)}
          </div>
        )}
      </div>
      {received >= GROUP_LIMIT && (
        <p className="border-b border-grid px-4 py-3 text-label text-muted">
          <Figures text={fill(t('querylog.first_groups'), { count: formatNumber(GROUP_LIMIT) })} small />
        </p>
      )}
    </>
  );
}
