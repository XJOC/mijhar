import { useMemo } from 'react';

import { spokenUnit } from '../../../components/currency';
import { useTheme, type Theme } from '../../../components/theme';
import { language, t } from '../../../i18n';
import { MarkButton, markRowClass } from '../MarkButton';
import { moveMarkFocus } from '../drill';
import { useMarks, type Marks } from '../drillContext';
import { Figure } from './kpiParts';
import type { RegionMap, RegionTile } from './regions';

const DARK = [8, 22, 38, 56, 80];
const LIGHT = [8, 22, 38, 56, 76];

function ramp(theme: Theme) {
  return (theme === 'dark' ? DARK : LIGHT).map((n) => `color-mix(in oklab, var(--color-accent) ${n}%, var(--color-panel))`);
}

interface TileProps {
  tile: RegionTile;
  index: number;
  marks: Marks;
  showValue: boolean;
  money: boolean;
  theme: Theme;
  colors: string[];
}

function Tile({ tile, index, marks, money, showValue, theme, colors }: TileProps) {
  const { value, name, short } = tile;
  const figure = value ? value.figure + (money ? ' ' + spokenUnit() : '') : t('regions.missing');
  const text = value?.level === 5 && theme === 'dark' ? 'text-on-accent' : 'text-ink';
  const base = value ? text : 'border-dashed text-muted';
  const selected = marks.lit(index) ? 'ring-2 ring-accent ring-inset' : '';
  const label = `${name} · ${figure}`;
  return (
    <li
      dir={language.dir}
      title={label}
      style={{ gridColumn: tile.col, gridRow: tile.row, backgroundColor: value ? colors[value.level - 1] : undefined }}
      className={`flex min-h-11 min-w-0 flex-col items-center justify-center rounded-sm border border-seam-strong px-0.5 text-center ${base} ${selected} ${markRowClass(marks, index)}`}
    >
      {marks.target(index) === null && <span className="sr-only">{label}</span>}
      <span aria-hidden="true" className="w-full truncate text-label-small font-medium">{short}</span>
      <span aria-hidden="true" dir="ltr" className={`max-w-full truncate font-figure text-figure-small ${value && !showValue ? 'hidden max-phone:block' : ''}`}>
        {value === null ? '—' : <Figure cell={value.cell} money={money} />}
      </span>
      {value && <MarkButton marks={marks} index={index} name={name} figure={figure} />}
    </li>
  );
}

function Key({ map, colors }: { map: RegionMap; colors: string[] }) {
  const high = map.ranked[0];
  const low = map.ranked.at(-1);
  const figure = (end: typeof high) => (
    <bdi dir="ltr" className="max-w-full truncate font-figure text-figure-small">
      {end !== undefined && <Figure cell={end.cell} money={map.money} />}
    </bdi>
  );
  return (
    <div aria-hidden="true" className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-label-small text-muted">
      {t('regions.low')}
      {figure(low)}
      <span className="flex gap-0.5">
        {colors.map((color) => <i key={color} style={{ backgroundColor: color }} className="h-2 w-4.5 rounded-hair border border-seam-strong" />)}
      </span>
      {figure(high)}
      {t('regions.high')}
    </div>
  );
}

export function RegionTiles({ map, column, showValue }: { map: RegionMap; column: string; showValue: boolean }) {
  const theme = useTheme();
  const colors = ramp(theme);
  // Project the 13 grid positions so an unknown or dropped row cannot own the tab stop.
  const categories = useMemo(
    () => ({ columns: [column], rows: map.tiles.map((tile) => [tile.value?.raw ?? null]), truncated: false }),
    [map, column],
  );
  const marks = useMarks(categories, column);
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <ul
        dir="ltr"
        onKeyDown={(event) => moveMarkFocus(event, event.key === 'ArrowUp' || event.key === 'ArrowDown' ? 'y' : 'x')}
        className="grid flex-1 grid-cols-4 grid-rows-5 gap-1 [&:has(li:hover)>li:not(:hover)]:opacity-55"
      >
        {map.tiles.map((tile, index) => (
          <Tile key={tile.name} tile={tile} index={index} marks={marks} showValue={showValue} theme={theme} colors={colors} money={map.money} />
        ))}
      </ul>
      <Key map={map} colors={colors} />
    </div>
  );
}
