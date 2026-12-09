import { useState, type KeyboardEvent } from 'react';

import { t } from '../../../i18n';
import { stepIndex } from '../drill';
import type { Marks } from '../drillContext';

interface CanvasMarksProps {
  marks: Marks;
  /** The widget's title: the group's name. */
  label: string;
  /** One name per row of the plot. */
  names: readonly string[];
  figure: (index: number) => string | null;
  /** The row the keyboard is on; null when focus is elsewhere. The plot highlights it. */
  onActive: (index: number | null) => void;
}

/**
 * The keyboard and screen reader layer over a canvas: one focusable group
 * (one tab stop however many rows), where the arrows move along the plot, the
 * plot shows the row's tooltip, and Enter filters. A canvas has no marks of its
 * own to focus, and a button per row would be a thousand of them in a long series.
 */
export function CanvasMarks({ marks, label, names, figure, onActive }: CanvasMarksProps) {
  const [at, setAt] = useState<number | null>(null);

  function move(next: number) {
    setAt(next);
    onActive(next);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const next = stepIndex(event.key, at ?? marks.start, names.length, 'x');
    if (next !== null) {
      event.preventDefault();
      move(next);
    } else if ((event.key === 'Enter' || event.key === ' ') && at !== null) {
      event.preventDefault();
      marks.pick(at, event.nativeEvent, event.currentTarget, figure(at));
    }
  }

  const sentence = at === null ? '' : [marks.label(at, names[at] ?? '', figure(at)), marks.hint(at)].filter((part) => part !== null).join('. ');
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
          onActive(null);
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
