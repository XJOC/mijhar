import { useState, type KeyboardEvent } from 'react';

import { t } from '../../../i18n';
import { stepIndex } from '../drill';
import type { Marks } from '../drillContext';
import { markName, menuFigure } from './chartMarks';

interface CanvasMarksProps {
  marks: Marks;
  /** The widget's title: the group's name. */
  label: string;
  /** One name per row of the plot. */
  names: readonly string[];
  /** The series of a split chart, where each row has one mark per series, counted together. */
  series?: readonly string[];
  /** The series stand on one another, the first at the foot, so the way up is to the next one. */
  piled?: boolean;
  figure: (index: number) => string | null;
  /** The row the keyboard is on, and its series on a split chart; null when focus is elsewhere. The plot highlights it. */
  onActive: (index: number | null, series: number | null) => void;
}

/**
 * The keyboard and screen reader layer over a canvas: one focusable group
 * (one tab stop however many rows), where the arrows move along the plot (up and
 * down through a split chart's series), the plot shows the row's tooltip, and Enter filters. A canvas has no marks of its
 * own to focus, and a button per row would be a thousand of them in a long series.
 */
export function CanvasMarks({ marks, label, names, series, piled = false, figure, onActive }: CanvasMarksProps) {
  const [at, setAt] = useState<number | null>(null);

  const each = series?.length ?? 1;
  const empty = series !== undefined && at !== null && figure(at) === null;

  function move(next: number) {
    setAt(next);
    onActive(Math.floor(next / each), series === undefined ? null : next % each);
  }

  /** The mark a key moves to: another row of the same series, or another series of the same row. */
  function after(key: string, from: number): number | null {
    const [row, one] = [Math.floor(from / each), from % each];
    if (series !== undefined && (key === 'ArrowUp' || key === 'ArrowDown')) {
      const next = (key === 'ArrowUp') === piled ? 'ArrowDown' : 'ArrowUp';
      return row * each + (stepIndex(next, one, each, 'y') ?? one);
    }
    const next = stepIndex(key, row, names.length, 'x');
    return next === null ? null : next * each + one;
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const next = after(event.key, at ?? marks.start);
    if (next !== null) {
      event.preventDefault();
      move(next);
    } else if ((event.key === 'Enter' || event.key === ' ') && at !== null) {
      event.preventDefault();
      // A series with nothing at this row has no mark to press.
      if (!empty) marks.pick(at, event.nativeEvent, event.currentTarget, menuFigure(marks, series !== undefined, at, figure));
    }
  }

  const sentence = at === null ? '' : [marks.label(at, markName(names, series, at), empty ? t('value.null') : figure(at)), empty ? null : marks.hint(at)].filter((part) => part !== null).join('. ');
  return (
    <>
      <div
        role="group"
        tabIndex={0}
        aria-label={label}
        aria-roledescription={t('drill.plot_role')}
        onFocus={() => move(marks.start)}
        onBlur={() => {
          setAt(null);
          onActive(null, null);
        }}
        onKeyDown={onKeyDown}
        className="pointer-events-none absolute inset-0 rounded-sm"
      />
      <p role="status" className="sr-only">
        {sentence}
      </p>
    </>
  );
}
