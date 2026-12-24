import { useEffect, useRef } from 'react';

import { MarkButton, markRowClass } from '../MarkButton';
import { moveMarkFocus } from '../drill';
import type { Marks } from '../drillContext';
import { useOnStage } from './BarList';
import type { PieNames as Place } from './chartConfig';

interface PieNamesProps {
  /** The slice names as the chart draws them, whole: a long one is cut by the layout and kept in the title. */
  names: readonly string[];
  /** One per name, as the ring draws them. */
  colors: readonly string[];
  /** One per name: its share of the total, already formatted. */
  shares: readonly string[];
  place: Exclude<Place, 'none'>;
  dir: 'rtl' | 'ltr';
  /** A slice and its name are one target: the name is a button when the slice filters. */
  marks: Marks;
  /** One per name: the slice's value as the card writes it. */
  figures: readonly (string | null)[];
  other?: boolean;
  onInspect?: (index: number | null) => void;
  current?: number | null;
}

// Beside the ring the names take a fixed share of the card, so the ring keeps the rest.
// Under it, or on a phone, they are capped in height and scroll, so the ring keeps its height.
const PLACE: Record<PieNamesProps['place'], string> = {
  side: 'flex order-first w-2/5 max-w-72 max-h-full @max-[420px]:order-last phone:@max-[420px]:max-h-30 @max-[420px]:w-full @max-[420px]:max-w-none max-phone:order-last max-phone:max-h-32 max-phone:w-full max-phone:max-w-none',
  below: 'flex max-h-32 w-full',
  phone: 'hidden max-h-32 w-full max-phone:flex',
};

// On the answer stage there is room for every amount, and the three stand in tight columns, so a share is never
// read across a gap from its name. Every row is a slice of the same grid.
const STAGE_COLUMNS =
  'in-[.answer-stage]:grid! in-[.answer-stage]:w-auto in-[.answer-stage]:max-w-136 in-[.answer-stage]:grid-cols-[auto_minmax(0,max-content)_max-content_max-content]! in-[.answer-stage]:content-start in-[.answer-stage]:gap-x-3 in-[.answer-stage]:max-phone:w-full in-[.answer-stage]:max-phone:max-h-56 in-[.answer-stage]:max-phone:justify-center';
const STAGE_ROW = 'in-[.answer-stage]:col-span-full! in-[.answer-stage]:grid! in-[.answer-stage]:grid-cols-subgrid';

/** Scrolling a long legend should never move the board under the pointer. */
function useVisibleRow(current: number | null, pinned: boolean) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const host = list.current;
    if (current === null || !host || host.scrollHeight <= host.clientHeight) return;
    const row = host.children[current];
    if (!(row instanceof HTMLElement)) return;
    const tail = host.lastElementChild;
    const reserved = pinned && tail instanceof HTMLElement && getComputedStyle(tail).position === 'sticky' ? tail.offsetHeight : 0;
    if (reserved && row === tail) return;
    const bottom = row.offsetTop + row.offsetHeight + reserved;
    if (row.offsetTop < host.scrollTop) host.scrollTop = row.offsetTop;
    else if (bottom > host.scrollTop + host.clientHeight) host.scrollTop = bottom - host.clientHeight;
  }, [current, pinned]);
  return list;
}

function rowStyle(pinned: boolean, active: boolean, long: boolean) {
  const place = pinned ? 'phone:sticky phone:bottom-0 phone:z-10 phone:bg-panel' : '';
  const highlight = active ? 'rounded-xs bg-panel-2! text-ink [&>button]:hover:bg-transparent!' : '';
  return `${place} ${highlight} ${long ? 'max-phone:col-span-2' : ''}`;
}

export function PieNames({ names, colors, shares, place, dir, marks, figures, other = false, current = null, onInspect }: PieNamesProps) {
  const list = useVisibleRow(current, other);
  // A board's narrow legend drops long amounts rather than cut the names.
  const widest = Math.max(4, ...figures.map((value) => value?.length ?? 0));
  const short = widest <= 9;
  const stage = useOnStage(list);
  const spacing = names.length > 10 ? 'leading-5' : 'gap-1.5';
  const density = names.length > 13 ? 'phone:@min-[421px]:pointer-fine:min-h-5.5' : '';
  const phone = names.length > 5 ? 'max-phone:grid! max-phone:auto-rows-max max-phone:grid-cols-2 max-phone:gap-x-4 max-phone:gap-y-0' : '';
  return (
    <ul
      ref={list}
      dir={dir}
      onPointerLeave={() => onInspect?.(null)}
      onBlur={() => onInspect?.(null)}
      tabIndex={!marks.active && names.length > 5 ? 0 : undefined}
      onKeyDown={(event) => moveMarkFocus(event, 'y')}
      className={`relative shrink-0 flex-col self-center overflow-y-auto text-label text-ink-2 in-[.answer-stage]:text-[length:clamp(var(--text-label),2cqi,20px)] ${place === 'side' ? STAGE_COLUMNS : ''} ${spacing} ${phone} ${PLACE[place]}`}
      data-testid="pie-names"
    >
      {names.map((name, index) => (
        <li
          key={index}
          data-inspected={index === current || undefined}
          onPointerEnter={(event) => { if (event.pointerType !== 'touch') onInspect?.(index); }}
          onFocus={() => onInspect?.(index)}
          className={`flex min-h-6 min-w-0 shrink-0 items-center gap-1.5 max-phone:min-h-8 max-phone:py-0.5 ${density} ${STAGE_ROW} ${rowStyle(other && index === names.length - 1, index === current, name.length > 9)} ${markRowClass(marks, index)}`}
        >
          <MarkButton marks={marks} index={index} name={name} figure={figures[index] ?? null} />
          <span aria-hidden="true" className="size-2.5 shrink-0 rounded-hair" style={{ backgroundColor: colors[index] }} />
          <span className="min-w-0 flex-1 truncate max-phone:line-clamp-2 max-phone:whitespace-normal max-phone:wrap-anywhere in-[.answer-stage]:me-4" title={name}>
            {name}
          </span>
          {/* Digits end at the right in both directions, so units stand under units. */}
          {(short || stage) && (
            <span dir="ltr" style={stage ? undefined : { minWidth: `${String(widest)}ch` }} className={`shrink-0 text-end font-figure font-semibold text-ink ${stage ? '' : 'max-phone:hidden'}`}>
              {figures[index]}
            </span>
          )}
          <span className="w-[6.5ch] shrink-0 text-end font-figure text-muted rtl:text-start max-phone:w-auto in-[.answer-stage]:ms-3">
            <bdi dir="ltr">{shares[index]}</bdi>
          </span>
        </li>
      ))}
    </ul>
  );
}
