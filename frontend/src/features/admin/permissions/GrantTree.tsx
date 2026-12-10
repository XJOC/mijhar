import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { FolderName } from '../roles/FolderName';
import { quoted } from '../roles/sentence';
import type { PointRow } from './personAccess';
import { ExtraTag, LevelWord, RoleTag, RowAction } from './Tags';

interface RemoveProps {
  busy: boolean;
  onRemove: (id: number, name: string) => void;
}

function Source({ row, busy, onRemove }: { row: PointRow } & RemoveProps) {
  const { name, id } = row.node;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-label-small text-muted @max-[480px]:col-span-2 @max-[480px]:ps-7.5">
      {(row.given === 'role' || row.given === 'covered') && <RoleTag />}
      {row.from !== null && <span>{fill(t('roles.level.from'), { name: quoted(row.from) })}</span>}
      {row.given === 'extra' && (
        <>
          <ExtraTag />
          <RowAction label={fill(t('person.remove_name'), { name })} disabled={busy} onClick={() => onRemove(id, name)}>
            {t('person.remove')}
          </RowAction>
        </>
      )}
      {row.repeated && (
        <>
          <span>{t('person.redundant')}</span>
          <RowAction label={fill(t('person.remove_repeated'), { name })} disabled={busy} onClick={() => onRemove(id, name)}>
            {t('person.remove_it')}
          </RowAction>
        </>
      )}
    </div>
  );
}

function Row({ row, ...remove }: { row: PointRow } & RemoveProps) {
  const { node } = row;
  const project = node.depth === 0;
  return (
    <>
      <div
        className={`grid grid-cols-[minmax(0,1fr)_84px_minmax(0,290px)] items-center gap-x-3 border-t border-grid py-1 ps-2 pe-3 @max-[480px]:grid-cols-[minmax(0,1fr)_auto] @max-[480px]:gap-x-1.5 @max-[480px]:pe-2 ${project ? 'min-h-12 bg-bg/50' : 'min-h-10.5'}`}
      >
        <FolderName name={node.name} depth={node.depth} seen={row.level !== 'no'}>
          {row.given !== null && node.under > 0 && <small className="block text-label-small font-normal text-muted">{fill(t('person.under'), { count: String(node.under) })}</small>}
        </FolderName>
        <div>
          <LevelWord level={row.level} />
        </div>
        <Source row={row} {...remove} />
      </div>
      {row.rows.length > 0 && (
        <ul>
          {row.rows.map((inner) => (
            <li key={inner.node.id}>
              <Row row={inner} {...remove} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** The person's grants as a tree: a granted folder says it once, for everything under it. */
export function GrantTree({ rows, ...remove }: { rows: readonly PointRow[] } & RemoveProps) {
  return (
    <ul>
      {rows.map((row) => (
        <li key={row.node.id} className="border-b border-seam last:border-b-0 [&:first-child>div]:border-t-0">
          <Row row={row} {...remove} />
        </li>
      ))}
    </ul>
  );
}
