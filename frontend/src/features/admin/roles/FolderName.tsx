import type { ReactNode } from 'react';

import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { Monogram } from '../../workspace/Monogram';

interface FolderNameProps {
  name: string;
  depth: number;
  /** Left out where the tree does not fold; null where this row has nothing to open. */
  fold?: { open: boolean; onFold: () => void } | null;
  /** Whether the folder is granted or seen; a folder outside reads quieter. */
  seen: boolean;
  /** Where a folder is picked: its name is then the button, stretched over the row it is in. */
  select?: { chosen: boolean; onSelect: () => void };
  children?: ReactNode;
}

function Twist({ name, open, onFold }: { name: string; open: boolean; onFold: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={fill(t(open ? 'tree.collapse' : 'tree.expand'), { name })}
      onClick={onFold}
      className="relative z-1 grid size-tool shrink-0 place-items-center rounded-sm text-muted hover:bg-panel-2 hover:text-ink before:absolute @max-[480px]:h-11 @max-[480px]:w-8 @max-[480px]:before:-inset-x-1.5 @max-[480px]:before:inset-y-0 @max-[400px]/editor:size-11"
    >
      <Icon name="chevronDown" size={16} className={`transition-transform duration-150 ease-standard ${open ? '' : 'rtl:rotate-90 ltr:-rotate-90'}`} />
    </button>
  );
}

/** A folder's place and name in a tree row: one guide line for each level, so depth reads without counting indents. */
export function FolderName({ name, depth, fold, seen, select, children }: FolderNameProps) {
  const project = depth === 0;
  return (
    <div className="flex min-w-0 items-center gap-2 self-stretch text-control leading-snug @max-[480px]:gap-1">
      <span aria-hidden="true" className="-my-1 -me-2 flex shrink-0 self-stretch @max-[480px]:-me-1 @max-[400px]/editor:max-w-5">
        {Array.from({ length: depth }, (_, level) => (
          <i key={level} className="w-5.5 before:ms-3 before:block before:h-full before:w-px before:bg-seam-strong @max-[480px]:w-3 @max-[480px]:before:ms-1.5" />
        ))}
      </span>
      {fold === null && <span className="size-tool shrink-0 @max-[480px]:w-8 @max-[400px]/editor:hidden" />}
      {fold != null && <Twist name={name} {...fold} />}
      {project ? <Monogram name={name} /> : <Icon name="folder" size={16} className="text-muted @max-[480px]:hidden" />}
      <span className={`min-w-0 wrap-anywhere ${project ? 'font-semibold' : ''} ${seen ? '' : 'font-normal text-ink-2'}`}>
        {select === undefined ? (
          name
        ) : (
          <button type="button" aria-expanded={select.chosen} onClick={select.onSelect} className="text-start outline-none after:absolute after:inset-0">
            {name}
          </button>
        )}
        {children}
      </span>
    </div>
  );
}
