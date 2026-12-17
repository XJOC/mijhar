import { memo } from 'react';

import { t } from '../../../i18n';
import { FolderName } from './FolderName';
import type { Access, Level } from './grants';
import { LevelControl } from './LevelControl';
import type { TreeRow } from './treeRows';

export interface RowActions {
  onLevel: (id: number, value: Access) => void;
  onFold: (id: number, open: boolean) => void;
}

interface FolderRowProps extends RowActions {
  id: number;
  name: string;
  depth: number;
  own: Level | undefined;
  level: Access;
  above: Access;
  from: string | null;
  expandable: boolean;
  open: boolean;
  matched: boolean;
  note: string;
  later: boolean;
}

// Plain values, so a change to one folder redraws the rows it changes and no others.
const FolderRow = memo(function FolderRow({ id, name, depth, own, level, above, from, expandable, open, matched, note, later, onLevel, onFold }: FolderRowProps) {
  const project = depth === 0;
  return (
    <div
      className={`grid grid-cols-[minmax(0,1fr)_214px] items-center gap-x-3 border-t border-grid py-1 ps-2 pe-3 @max-[480px]:grid-cols-[minmax(0,1fr)_auto] @max-[480px]:gap-x-1.5 @max-[480px]:ps-1 @max-[480px]:pe-2 @max-[360px]:grid-cols-1 @max-[360px]:gap-y-2 @max-[360px]:p-2 ${project ? 'min-h-12' : 'min-h-10.5'} ${matched ? 'bg-accent-wash' : project ? 'bg-bg/50' : ''}`}
    >
      <FolderName name={name} depth={depth} seen={level !== 'no'} fold={expandable ? { open, onFold: () => onFold(id, !open) } : null}>
        {note !== '' && (
          <small className="block text-label-small font-normal text-muted">
            {note}
            {later && <span className="@max-[480px]:hidden">{t('roles.includes_later')}</span>}
          </small>
        )}
      </FolderName>
      <LevelControl name={name} own={own} above={above} from={from} onChange={(value) => onLevel(id, value)} />
    </div>
  );
});

function Branch({ row, actions }: { row: TreeRow; actions: RowActions }) {
  return (
    <>
      <FolderRow
        id={row.node.id}
        name={row.node.name}
        depth={row.node.depth}
        own={row.own}
        level={row.access.level}
        above={row.access.above}
        from={row.from}
        expandable={row.expandable}
        open={row.open}
        matched={row.matched}
        note={row.note?.text ?? ''}
        later={row.note?.later ?? false}
        {...actions}
      />
      {row.rows.length > 0 && (
        <ul>
          {row.rows.map((inner) => (
            <li key={inner.node.id}>
              <Branch row={inner} actions={actions} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** The projects with what is under them, each project a block of its own. */
export function FolderRows({ rows, actions }: { rows: readonly TreeRow[]; actions: RowActions }) {
  return (
    <ul>
      {rows.map((row) => (
        <li key={row.node.id} className="border-b border-seam last:border-b-0 [&:first-child>div]:border-t-0">
          <Branch row={row} actions={actions} />
        </li>
      ))}
    </ul>
  );
}
