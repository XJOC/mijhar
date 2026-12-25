import { useLayoutEffect, useState, type RefObject } from 'react';

import { bringIn, OWN_ROOM, watchView } from '../features/dashboards/charts/columnsInView';
import { Icon } from './icons';

interface Props {
  /** The part of the table that scrolls. */
  region: RefObject<HTMLElement | null>;
  /** What decides the table's width: when it changes, the table is measured again. */
  content: unknown;
}

/**
 * Says at the end of the names that more columns follow, and leads to them: a phone shows two of six, and its edge can
 * fall right between two columns, where nothing looks cut. A pointer's alone: a reader has the whole table, and the
 * focus brings its columns into view.
 */
export function FurtherColumns({ region, content }: Props) {
  const [more, setMore] = useState(false);
  useLayoutEffect(() => {
    const view = region.current;
    if (view === null) return undefined;
    return watchView(view, () => setMore(view.scrollWidth - view.clientWidth - Math.abs(view.scrollLeft) > OWN_ROOM));
  }, [region, content]);
  if (!more) return null;
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      data-more="end"
      // Hidden from a reader, it must not take the focus either.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => region.current !== null && bringIn(region.current, 'end')}
      // The sign stands on the last cell's own padding, so it covers no word of a column that ends at the edge, nor the line under the names.
      className="absolute end-0 top-0 z-2 flex h-[calc(var(--spacing-field)-1px)] w-7 cursor-pointer items-center justify-end from-transparent to-panel to-50% text-accent-text after:absolute after:inset-x-0 after:top-0 after:h-field pointer-coarse:w-11 ltr:bg-linear-to-r rtl:bg-linear-to-l"
    >
      <Icon name="chevronForward" size={16} className="rtl:-scale-x-100" />
    </button>
  );
}
