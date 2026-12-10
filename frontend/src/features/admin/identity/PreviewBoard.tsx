import type { Layout } from '../../../api/types';
import { Amount } from '../../../components/Riyal';
import { t, type MessageKey } from '../../../i18n';
import type { Hex } from '../../identity/colorMath';

// Sample figures that stand for a client's board, labelled as sample data.
const STORE = [31, 34, 33, 38, 36, 41, 40, 44, 42, 47, 45, 50, 49, 53];
const APP = [12, 13, 15, 14, 17, 18, 17, 20, 22, 21, 24, 25, 27, 28];
const CITIES: readonly { name: MessageKey; value: number }[] = [
  { name: 'identity.sample_riyadh', value: 482300 },
  { name: 'identity.sample_jeddah', value: 351900 },
  { name: 'identity.sample_dammam', value: 214600 },
];
const LARGEST = 482300;

const CELL = 'min-w-0 bg-panel px-3 pt-2.5 pb-3';

// The board's two shapes (DESIGN.md, Layout), on the sample's two columns.
const SHAPES: Record<Layout, { board: string; cell: string }> = {
  seamed: { board: 'gap-px overflow-hidden rounded-md border border-seam bg-seam', cell: CELL },
  spaced: { board: 'gap-3', cell: `${CELL} rounded-md border border-seam` },
};

function Delta({ up, children }: { up: boolean; children: string }) {
  return (
    <div className={`mt-0.5 font-mono text-mono-small font-medium ${up ? 'text-up' : 'text-down'}`}>
      {/* The direction is on the inside, so the line starts where the page's text does. */}
      <span dir="ltr" className="inline-flex items-center gap-1">
        <svg viewBox="0 0 8 8" aria-hidden="true" className="size-2 fill-current">
          <path d={up ? 'M4 1 8 7H0z' : 'M4 7 0 1h8z'} />
        </svg>
        {children}
      </span>
    </div>
  );
}

function Line({ data, color, width }: { data: readonly number[]; color: Hex; width: number }) {
  const points = data.map((value, index) => `${((index * 300) / 13).toFixed(1)},${(70 - (value - 8) * 1.3).toFixed(1)}`).join(' ');
  return <polyline points={points} fill="none" stroke={color} strokeWidth={width} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />;
}

function Channels({ first, second, cell }: { first: Hex; second: Hex; cell: string }) {
  const names: readonly [MessageKey, Hex][] = [
    ['identity.sample_store', first],
    ['identity.sample_app', second],
  ];
  return (
    <div className={`${cell} col-span-2`}>
      <h4 className="truncate text-label font-semibold">{t('identity.sample_channels')}</h4>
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
        <Line data={APP} color={second} width={1.75} />
        <Line data={STORE} color={first} width={2} />
      </svg>
    </div>
  );
}

function Cities({ color, cell }: { color: Hex; cell: string }) {
  return (
    <div className={`${cell} col-span-2`}>
      <h4 className="truncate text-label font-semibold">{t('identity.sample_cities')}</h4>
      <div className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 text-label-small">
        {CITIES.map((city) => (
          <div key={city.name} className="contents">
            <span className="text-ink-2">{t(city.name)}</span>
            <span aria-hidden="true">
              <span style={{ width: `${String(Math.round((city.value / LARGEST) * 100))}%`, background: color }} className="block h-2.5 rounded-e-[3px]" />
            </span>
            <span dir="ltr" className="font-mono text-mono-small">
              {city.value.toLocaleString('en-US')}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** A small board in the identity's colours: two figures, a two-series line, and a bar list. */
export function PreviewBoard({ series, layout }: { series: readonly Hex[]; layout: Layout }) {
  const [first = '', second = ''] = series;
  const { board, cell } = SHAPES[layout];
  return (
    <div className={`grid grid-cols-2 ${board}`}>
      <div className={cell}>
        <h4 className="truncate text-label font-medium text-ink-2">{t('identity.sample_revenue')}</h4>
        <div className="mt-0.5 font-mono text-figure-kpi-phone font-medium">
          <Amount>1,284,500</Amount>
        </div>
        <Delta up>+8.4%</Delta>
      </div>
      <div className={cell}>
        <h4 className="truncate text-label font-medium text-ink-2">{t('identity.sample_orders')}</h4>
        <div className="mt-0.5 font-mono text-figure-kpi-phone font-medium">
          <bdi dir="ltr">3,912</bdi>
        </div>
        <Delta up={false}>−2.1%</Delta>
      </div>
      <Channels first={first} second={second} cell={cell} />
      <Cities color={first} cell={cell} />
    </div>
  );
}
