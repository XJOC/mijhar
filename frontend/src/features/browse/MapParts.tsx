import type { ReactNode, Ref } from 'react';

import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useGridShape } from '../workspace/data/grids';
import { MAP_COLUMNS } from './spans';

/** The page's own filter field, at inline-end of the headline row; 260px, the full width on phones. */
export function PageFilter({ label, value, onChange, ref }: { label: string; value: string; onChange: (value: string) => void; ref?: Ref<HTMLInputElement> }) {
  return (
    <label className="flex h-control w-65 items-center gap-2 rounded-sm border border-seam bg-panel ps-2.5 pe-2 text-muted focus-within:border-accent max-phone:h-11 max-phone:w-full">
      <Icon name="search" />
      <input
        ref={ref}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        placeholder={label}
        className="min-w-0 flex-1 bg-transparent text-control text-ink outline-none placeholder:text-muted"
      />
    </label>
  );
}

interface MapHeadProps {
  lead?: ReactNode;
  title: ReactNode;
  tag?: ReactNode;
  line?: string | undefined;
  /** For a page that takes focus to its name when it opens. */
  titleRef?: Ref<HTMLHeadingElement>;
  children?: ReactNode;
}

/** The headline and its muted line on the left, the page's controls on the right. While data loads the line is left out. */
export function MapHead({ lead, title, tag, line, titleRef, children }: MapHeadProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 max-phone:flex-col max-phone:items-stretch">
      <div className="flex min-w-0 items-center gap-3">
        {lead}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 ref={titleRef} tabIndex={titleRef ? -1 : undefined} className="min-w-0 text-board-title font-bold text-balance wrap-anywhere outline-none max-phone:text-headline">{title}</h1>
            {tag}
          </div>
          {line !== undefined && <p className="text-control text-muted">{line}</p>}
        </div>
      </div>
      {children !== undefined && <div className="flex flex-wrap items-center gap-2 max-phone:flex-col max-phone:items-stretch">{children}</div>}
    </div>
  );
}

/** What stands where a filter left nothing: the words, and the way to clear it. */
export function NoMatch({ message, onClear }: { message: string; onClear: () => void }) {
  return (
    <div role="status" className="mt-4.5 flex flex-col items-start gap-3 rounded-sheet bg-panel px-4.5 py-5 text-control text-ink-2">
      <p>{message}</p>
      <Button className="max-phone:h-11" onClick={onClear}>{t('browse.clear_filter')}</Button>
    </div>
  );
}

function TileSkeleton({ cell }: { cell: string }) {
  return (
    <li className={`${cell} flex flex-col gap-3 p-3.5`}>
      <span className="block aspect-[5/2] animate-pulse rounded-sm bg-skel" />
      <SkeletonBar className="w-3/5" />
      <SkeletonBar className="h-2 w-2/5" />
    </li>
  );
}

/** Tiles' shape while the tree loads. */
export function TileSkeletons({ count, className = MAP_COLUMNS }: { count: number; className?: string }) {
  const { grid, cell } = useGridShape();
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true">
      <ul className={`${grid} ${className}`}>
        {Array.from({ length: count }, (_, index) => (
          <TileSkeleton key={index} cell={cell} />
        ))}
      </ul>
    </div>
  );
}
