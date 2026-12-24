import { useMemo } from 'react';

import { t } from '../../../i18n';
import { fill } from '../drill';
import { formatNumber } from './format';
import { Figure } from './kpiParts';
import { FLOW_LIMIT, largestFirst, type Flow, type Sankey } from './sankey';
import { nodeLimit, tooMany } from './sankeyLayout';
import { useFittingRows } from './useFit';
import type { Size } from './useSize';

function FlowRow({ flow, max, money }: { flow: Flow; max: number; money: boolean }) {
  return (
    <li data-row className="flex flex-col gap-1.5 py-1.5">
      <div className="flex min-w-0 items-center gap-1.5 text-label text-ink-2">
        <bdi className="truncate" title={flow.source.name}>{flow.source.name}</bdi>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-muted rtl:rotate-180" aria-hidden="true">
          <path d="m9 5 7 7-7 7" />
        </svg>
        <bdi className="truncate" title={flow.target.name}>{flow.target.name}</bdi>
        <span dir="ltr" className="ms-auto shrink-0 font-figure text-figure text-ink">
          <Figure cell={flow.cell} money={money} />
        </span>
      </div>
      <div aria-hidden="true" className="h-1.5 rounded-hair bg-grid">
        <div className="h-full rounded-hair bg-series-1" style={{ width: `${String(100 * (flow.weight / max))}%` }} />
      </div>
    </li>
  );
}

interface ListProps {
  chart: Sankey;
  summary: string;
  size: Size;
}

/** Rank a copy, keeping the query order stable for ties. Only the first 120 rows need measuring. */
export function SankeyList({ chart, summary, size }: ListProps) {
  const ranked = useMemo(() => [...chart.flows].sort(largestFirst).slice(0, FLOW_LIMIT), [chart]);
  const width = size.width;
  const warning = tooMany(chart, width);
  const { ref, rows } = useFittingRows<HTMLUListElement>([width, size.height, warning, ranked.length].join('|'));
  const shown = ranked.slice(0, rows ?? FLOW_LIMIT);
  const rest = chart.flows.length - shown.length;
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      {warning && (
        <p className="border-b border-seam pb-1.5 text-label-small text-muted">
          {fill(t('sankey.limit'), { nodes: formatNumber(nodeLimit(width)), flows: formatNumber(FLOW_LIMIT) })}
        </p>
      )}
      <ul ref={ref} aria-label={summary} className="min-h-0 flex-1">
        {shown.map((flow, index) => (
          <FlowRow key={index} flow={flow} max={ranked[0]?.weight ?? 1} money={chart.money} />
        ))}
      </ul>
      {rest > 0 && <p className="pt-1 text-label-small text-muted">{fill(t('sankey.more'), { count: formatNumber(rest) })}</p>}
    </div>
  );
}
