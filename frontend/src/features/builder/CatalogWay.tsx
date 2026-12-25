import { useContext, useState } from 'react';
import { Link, useLocation, useMatch } from 'react-router';

import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { CatalogFolderContext } from '../catalog/catalogFolder';
import { catalogDestinations, catalogPath } from '../catalog/catalogRoute';
import { useSubject } from '../questions/words';
import { folderOf, pathName, type FolderPath } from '../workspace/treeModel';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { useBuilderEnv } from './BuilderContext';
import { OPTION } from './Options';
import { Panel, PanelBody } from './Panel';

interface Destinations {
  projectId: number;
  /** Where the draft is headed. */
  folderId: number;
  folders: readonly FolderPath[];
}

/** The catalog, for a new question whose author may write in the folder it is headed for; null where it has no place. */
function useDestinations(): Destinations | null {
  const { projectId } = useBuilderEnv();
  const folderId = useContext(CatalogFolderContext);
  const asked = useMatch('/questions/new') !== null;
  const subject = useSubject();
  const me = useMe();
  const tree = useWorkspaceTree();
  if (folderId === null || !asked || subject !== 'question' || !me.isSuccess || me.isFetching || !tree.isSuccess || tree.isFetching) return null;
  const folders = catalogDestinations(me.data, tree.data, projectId)?.folders ?? [];
  // A folder no longer theirs offers nothing: another one is never put in its place in silence.
  return folders.some((path) => folderOf(path).id === folderId) ? { projectId, folderId, folders } : null;
}

/** The folders the catalog can keep the question in, each the way to it. */
export function CatalogFolders({ projectId, folderId, folders, origin }: Destinations & { origin: string }) {
  return folders.map((path) => {
    const { id } = folderOf(path);
    return (
      <Link key={id} to={catalogPath({ projectId, folderId: id })} state={origin} data-option data-first={id === folderId || undefined}
        className={`${OPTION} ps-3 text-ink no-underline`}>
        <Icon name="folder" size={18} className="text-muted" />
        <bdi className="min-w-0 wrap-anywhere">{pathName(path)}</bdi>
      </Link>
    );
  });
}

/** "من فهرس النماذج". The catalog keeps its questions in a folder, so where there are several one is asked for first. */
export function CatalogWay({ className }: { className: string }) {
  const way = useDestinations();
  const origin = useLocation().key;
  const [anchor, open] = useState<HTMLElement | null>(null);
  if (way === null) return null;
  const face = <><Icon name="link" />{t('catalogHome.fromCatalog')}</>;
  if (way.folders.length === 1) {
    return <Link to={catalogPath(way)} state={origin} className={`${className} text-ink no-underline`}>{face}</Link>;
  }
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={(event) => open(event.currentTarget)} className={className}>{face}</button>
      {anchor && (
        <Panel title={t('catalogHome.pickFolder')} anchor={anchor} onClose={() => open(null)}>
          <PanelBody><CatalogFolders {...way} origin={origin} /></PanelBody>
        </Panel>
      )}
    </>
  );
}
