import { useQuery } from '@tanstack/react-query';
import { useRef } from 'react';

import { trashQuery, type TrashList } from '../../api/trash';
import type { WorkspaceFolder } from '../../api/types';
import { ErrorState } from '../../components/ErrorState';
import { ShowColumnButton } from '../../components/ShowColumnButton';
import { SkeletonBar } from '../../components/Skeleton';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { findFolder, pathName } from '../workspace/treeModel';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { TrashRow } from './TrashRow';

const LIST = 'divide-y divide-seam rounded-md border border-seam bg-panel';

/** Rows in the list's own shape while it loads. */
function Loading() {
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true">
      <ul className={LIST}>
        {['w-2/5', 'w-1/3', 'w-1/2', 'w-1/4'].map((width) => (
          <li key={width} className="flex flex-col gap-2.5 px-3.5 py-4">
            <SkeletonBar className={`h-3.5 ${width}`} />
            <SkeletonBar className="h-2 w-3/5" />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Empty() {
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-seam bg-panel px-4.5 py-5.5 text-control text-ink-2">
      <Icon name="trash" className="mt-0.5 shrink-0 text-muted" />
      <div>
        <p>{t('trash.empty')}</p>
        <p className="mt-1 text-label text-muted text-pretty">{t('trash.empty_hint')}</p>
      </div>
    </div>
  );
}

function Items({ list, projects, onGone }: { list: TrashList; projects: readonly WorkspaceFolder[]; onGone: () => void }) {
  if (list.items.length === 0) {
    return <Empty />;
  }
  const folderName = (id: number) => {
    const path = findFolder(projects, id);
    return path === null ? null : pathName(path);
  };
  return (
    <>
      <ul className={LIST}>
        {list.items.map((item) => (
          <TrashRow key={`${item.kind}:${String(item.id)}`} item={item} folder={folderName(item.folder_id)} onGone={onGone} />
        ))}
      </ul>
      {list.truncated && <p className="text-label text-muted">{t('trash.truncated')}</p>}
    </>
  );
}

/** "المهملات": what was moved here, newest first, to be restored or deleted for good. */
export function TrashPage() {
  const trash = useQuery(trashQuery());
  // The folder names: the tree the sidebar already holds.
  const tree = useWorkspaceTree();
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <section className="flex max-w-4xl flex-col gap-4">
      <header>
        <div className="flex items-center gap-2">
          <ShowColumnButton />
          <h1 ref={heading} tabIndex={-1} className="text-headline font-semibold">
            {t('trash.title')}
          </h1>
        </div>
        <p className="mt-0.5 text-control text-muted text-pretty">{t('trash.desc')}</p>
      </header>
      {trash.isPending && <Loading />}
      {trash.isError && <ErrorState error={trash.error} onRetry={() => void trash.refetch()} />}
      {trash.isSuccess && <Items list={trash.data} projects={tree.data?.projects ?? []} onGone={() => heading.current?.focus()} />}
    </section>
  );
}
