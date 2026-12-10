import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import type { WrittenRole } from '../../../api/types';
import { SkeletonBar } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { useWorkspaceTree } from '../../workspace/useWorkspaceTree';
import { useRoles } from '../adminQueries';
import { FailedBox } from '../roles/FailedBox';
import { indexFolders, type FolderIndex } from '../roles/folderIndex';
import { FolderName } from '../roles/FolderName';
import { SearchField } from '../roles/SearchField';
import { quoted } from '../roles/sentence';
import { FolderRoles } from './FolderRoles';
import { folderRows, type FolderListRow } from './folderRows';

interface FolderLineProps {
  row: FolderListRow;
  chosen: boolean;
  onChoose: () => void;
  onFold: () => void;
}

function FolderLine({ row, chosen, onChoose, onFold }: FolderLineProps) {
  const { node, expandable, open } = row;
  const project = node.depth === 0;
  return (
    <div className={`relative flex items-center ps-2 pe-3 py-1 hover:bg-panel-2 has-[[aria-expanded]:focus-visible]:outline-2 has-[[aria-expanded]:focus-visible]:outline-accent @max-[480px]:ps-1 ${project ? 'min-h-12' : 'min-h-10.5'} ${chosen ? 'bg-accent-wash' : project ? 'bg-bg/50' : ''}`}>
      <FolderName name={node.name} depth={node.depth} seen fold={expandable ? { open, onFold } : null} select={{ chosen, onSelect: onChoose }} />
    </div>
  );
}

/** The folder tree: pick a folder, and under its row are the roles that see it. */
function Folders({ index, roles }: { index: FolderIndex; roles: readonly WrittenRole[] }) {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<ReadonlyMap<number, boolean>>(new Map());
  // The chosen folder is in the address, so a link opens it.
  const asked = Number(params.get('folder'));
  const chosen = index.nodes.has(asked) ? asked : null;
  const rows = folderRows(index, { search, open, chosen });
  const choose = (id: number) => setParams(id === chosen ? {} : { folder: String(id) }, { replace: true });

  if (index.roots.length === 0) {
    return <p className="rounded-md border border-seam bg-panel px-4 py-7 text-control text-ink-2">{t('access.no_folders')}</p>;
  }
  return (
    <section aria-label={t('access.folders')} className="@container overflow-hidden rounded-md border border-seam bg-panel">
      <div className="flex border-b border-seam px-3 py-2">
        <SearchField label={t('roles.find_folder')} placeholder={t('roles.find_folder')} value={search} onChange={setSearch} className="w-full max-w-80 @max-[480px]:max-w-none" />
      </div>
      {rows.length === 0 && <p className="px-4 py-7 text-control text-ink-2">{fill(t('roles.no_folder_named'), { name: quoted(search.trim()) })}</p>}
      <ul>
        {rows.map((row) => (
          <li key={row.node.id} className={row.node.depth === 0 ? 'border-t border-seam first:border-t-0' : 'border-t border-grid'}>
            <FolderLine row={row} chosen={row.node.id === chosen} onChoose={() => choose(row.node.id)} onFold={() => setOpen(new Map([...open, [row.node.id, !row.open]]))} />
            {row.node.id === chosen && <FolderRoles index={index} roles={roles} folder={row.node.id} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Loading() {
  return (
    <div role="status" aria-busy="true" aria-label={t('access.loading')} className="overflow-hidden rounded-md border border-seam bg-panel">
      {['w-2/5', 'w-3/5', 'w-1/2', 'w-4/6', 'w-1/2', 'w-3/6'].map((width, row) => (
        <div key={row} className="border-b border-grid px-4 py-4 last:border-b-0">
          <SkeletonBar className={width} />
        </div>
      ))}
    </div>
  );
}

/** Who sees each folder, worked out in the browser from the roles and the tree: two requests, however many folders. */
export function FoldersPage() {
  const roles = useRoles();
  // The admin's tree holds every folder, and the sidebar already loaded it.
  const tree = useWorkspaceTree();
  const index = useMemo(() => (tree.data === undefined ? undefined : indexFolders(tree.data.projects)), [tree.data]);
  const failed = [roles, tree].filter((query) => query.isError && query.data === undefined);
  return (
    <div className="flex max-w-245 flex-col gap-4">
      <h2 className="sr-only">{t('access.folders_title')}</h2>
      <p className="max-w-[78ch] text-control text-muted text-pretty">{t('access.folders_lede')}</p>
      {roles.data !== undefined && index !== undefined ? (
        <Folders index={index} roles={roles.data} />
      ) : failed.length > 0 ? (
        <FailedBox title={t('access.failed_title')} error={failed[0]?.error} onRetry={() => failed.forEach((query) => void query.refetch())} />
      ) : (
        <Loading />
      )}
    </div>
  );
}
