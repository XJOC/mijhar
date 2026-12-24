import { Amount } from '../../../components/Riyal';
import { t } from '../../../i18n';
import { fill } from '../drill';
import { formatNumber } from './format';
import type { RegionMap } from './regions';
import { useFittingRows } from './useFit';

function RegionRow({ value, map }: { value: RegionMap['ranked'][number]; map: RegionMap }) {
  const low = map.ranked.at(-1)?.units ?? 0n;
  const high = map.ranked[0]?.units ?? 0n;
  const floor = low < 0n ? low : 0n;
  const range = (high > 0n ? high : 0n) - floor;
  const percent = (amount: bigint) => range === 0n ? '0%' : `${Number(amount * 10000n / range) / 100}%`;
  const offset = percent((value.units < 0n ? value.units : 0n) - floor);
  const width = percent(value.units < 0n ? -value.units : value.units);
  return (
    <li data-row className="pb-2">
      <div className="flex min-w-0 items-baseline justify-between gap-1 text-label-small">
        <span className="truncate" title={value.name}>{value.name}</span>
        <span dir="ltr" className="max-w-full truncate font-figure text-figure-small" title={value.figure}>
          {map.money ? <Amount>{value.figure}</Amount> : value.figure}
        </span>
      </div>
      <span aria-hidden="true" className="mt-1 block h-1.5 rounded-xs bg-panel-2">
        <i className="block h-full rounded-xs bg-accent" style={{ marginInlineStart: offset, width }} />
      </span>
    </li>
  );
}

function Ranking({ map, count }: { map: RegionMap; count: number }) {
  return (
    <ol aria-label={t('regions.ranking')}>
      {map.ranked.slice(0, count).map((value) => <RegionRow key={value.name} value={value} map={map} />)}
    </ol>
  );
}

export function RegionList({ map, width, height }: { map: RegionMap; width: number; height: number }) {
  const { ref, rows } = useFittingRows<HTMLDivElement>(`${width}:${height}:${map.ranked.length}`);
  const count = rows ?? map.ranked.length;
  return (
    <div ref={ref} className="w-[42%] min-w-0 overflow-hidden max-phone:hidden">
      <Ranking map={map} count={count} />
      {count < map.ranked.length && (
        <p className="text-label-small text-muted">{fill(t('regions.more'), { count: formatNumber(map.ranked.length - count) })}</p>
      )}
    </div>
  );
}

export function MobileRegionList({ map }: { map: RegionMap }) {
  return (
    <div className="hidden border-t border-seam pt-2 max-phone:block">
      <Ranking map={map} count={map.ranked.length} />
    </div>
  );
}
