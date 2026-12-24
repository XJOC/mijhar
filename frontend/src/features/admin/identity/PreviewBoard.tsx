import type { CSSProperties } from 'react';

import type { Cell, Layout, QueryResult } from '../../../api/types';
import { t, type MessageKey } from '../../../i18n';
import { HBarChart } from '../../dashboards/charts/HBarChart';
import { KpiCompare, KpiFigure } from '../../dashboards/charts/kpiParts';
import { KpiSeriesCard } from '../../dashboards/charts/KpiSeriesCard';
import type { Hex } from '../../identity/colorMath';

// Sample figures that stand for a client's board, labelled as sample data.
const STORE = [31, 34, 33, 38, 36, 41, 40, 44, 42, 47, 45, 50, 49, 53];
const APP = [12, 13, 15, 14, 17, 18, 17, 20, 22, 21, 24, 25, 27, 28];
const REVENUE = [842000, 910500, 888200, 1004300, 1062700, 1031900, 1128400, 1176000, 1149300, 1212800, 1184963, 1284500];
const CITIES: readonly [MessageKey, number][] = [
  ['identity.sample_riyadh', 482300],
  ['identity.sample_jeddah', 351900],
  ['identity.sample_dammam', 214600],
];

const revenue: QueryResult = {
  columns: ['month', 'total'],
  rows: REVENUE.map((total, index) => [`2026-${String(index + 1).padStart(2, '0')}-01`, total]),
  truncated: false,
};

// The board's cell on a smaller sheet: the lengths are what a trend runs over to meet the cell's edges.
const CELL = '@container flex min-w-0 flex-col overflow-hidden [--cell-b:14px] [--cell-x:14px] px-(--cell-x) pt-2.5 pb-(--cell-b)';

// The board's two shapes (DESIGN.md, Layout), on the sample's two columns.
const SHAPES: Record<Layout, { board: string; cell: string }> = {
  seamed: { board: '-mx-3.5 gap-px overflow-hidden border-y border-seam', cell: `${CELL} outline-1 outline-seam` },
  spaced: { board: 'gap-3', cell: `${CELL} rounded-sheet` },
};

const TITLE = 'truncate text-label font-medium text-ink-2';

/** The number that leads, on the brand's colour, with its trend. */
function Lead({ cell }: { cell: string }) {
  return (
    <div data-lead="" className={`${cell} col-span-2 h-50 bg-field [--figure-max:52px]`}>
      <h4 className={`${TITLE} on-field`}>{t('identity.sample_revenue')}</h4>
      <div className="on-field flex min-h-0 flex-1 flex-col">
        <KpiSeriesCard result={revenue} visual={{ x: 'month', y: ['total'], money: ['total'], kpi_mode: 'series' }} title={t('identity.sample_revenue')} rows={2} />
      </div>
    </div>
  );
}

function Number({ title, value, previous, change, cell }: { title: MessageKey; value: Cell; previous: Cell; change: number; cell: string }) {
  return (
    <div className={`${cell} bg-panel [--figure-max:40px]`}>
      <h4 className={TITLE}>{t(title)}</h4>
      <KpiFigure cell={value} money={false} />
      <KpiCompare change={change} previous={previous} money={false} />
    </div>
  );
}

function Line({ data, color }: { data: readonly number[]; color: Hex }) {
  const points = data.map((value, index) => `${((index * 300) / 13).toFixed(1)},${(70 - (value - 8) * 1.3).toFixed(1)}`).join(' ');
  return <polyline points={points} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />;
}

function Channels({ first, second, cell }: { first: Hex; second: Hex; cell: string }) {
  const names: readonly [MessageKey, Hex][] = [
    ['identity.sample_store', first],
    ['identity.sample_app', second],
  ];
  return (
    <div className={`${cell} col-span-2 bg-panel`}>
      <h4 className={TITLE}>{t('identity.sample_channels')}</h4>
      <div className="mt-1 mb-0.5 flex gap-3 text-label-small text-ink-2">
        {names.map(([name, color]) => (
          <span key={name} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" style={{ background: color }} className="h-0.75 w-2.5 rounded-hair" />
            {t(name)}
          </span>
        ))}
      </div>
      <svg viewBox="0 0 300 72" preserveAspectRatio="none" role="img" aria-label={t('identity.sample_chart')} className="block h-18 w-full overflow-visible">
        <line x1="0" x2="300" y1="24" y2="24" className="stroke-grid" />
        <line x1="0" x2="300" y1="48" y2="48" className="stroke-grid" />
        <line x1="0" x2="300" y1="71.5" y2="71.5" className="stroke-seam-strong" />
        <Line data={APP} color={second} />
        <Line data={STORE} color={first} />
      </svg>
    </div>
  );
}

function Cities({ cell }: { cell: string }) {
  const result: QueryResult = { columns: ['city', 'total'], rows: CITIES.map(([name, total]) => [t(name), total]), truncated: false };
  return (
    <div className={`${cell} col-span-2 h-44 bg-panel`}>
      <h4 className={TITLE}>{t('identity.sample_cities')}</h4>
      <HBarChart result={result} visual={{ x: 'city', y: ['total'], money: [] }} title={t('identity.sample_cities')} rows={1} />
    </div>
  );
}

/** A small board in the identity's colours, from the board's own parts: the number that leads, two more, a two-series line and a bar list. */
export function PreviewBoard({ series, layout }: { series: readonly Hex[]; layout: Layout }) {
  const [first = '', second = ''] = series;
  const { board, cell } = SHAPES[layout];
  const slots = Object.fromEntries(series.map((color, index) => [`--color-series-${String(index + 1)}`, color])) as CSSProperties;
  return (
    <div style={slots} className={`grid grid-cols-2 ${board}`}>
      <Lead cell={cell} />
      <Number title="identity.sample_orders" value={3912} previous={3996} change={-0.021} cell={cell} />
      <Number title="identity.sample_customers" value={2140} previous={2015} change={0.062} cell={cell} />
      <Channels first={first} second={second} cell={cell} />
      <Cities cell={cell} />
    </div>
  );
}
