import { memo, useDeferredValue, useMemo, useState } from 'react';

import { Button } from '../../../components/Button';
import { plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import type { FolderIndex } from './folderIndex';
import { FolderRows, type RowActions } from './FolderRows';
import { accessMap } from './grants';
import { SearchField } from './SearchField';
import { quoted } from './sentence';
import { treeRows, type TreeView } from './treeRows';
import type { TreeDraft } from './useRoleDraft';
import { ViewSwitch } from './ViewSwitch';

interface FolderSheetProps {
  index: FolderIndex;
  draft: TreeDraft;
  actions: RowActions;
  onView: (view: TreeView) => void;
}

function Foot({ outside, onShowAll }: { outside: number; onShowAll: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-seam px-3.5 py-2.5 text-label text-muted">
      <span>{t('roles.covers_note')}</span>
      {outside > 0 && (
        <span className="flex flex-wrap items-center gap-x-2">
          {plural('roles.projects_outside', outside, String(outside))}
          <button type="button" onClick={onShowAll} className="rounded-sm px-2 py-1 text-ink-2 hover:bg-panel-2 hover:text-ink max-phone:py-2.5">
            {t('roles.show_all')}
          </button>
        </span>
      )}
    </div>
  );
}

/** The one tree a role is read and written on: "what it grants" and "all folders" are a filter, not a mode. */
export const FolderSheet = memo(function FolderSheet({ index, draft, actions, onView }: FolderSheetProps) {
  const [search, setSearch] = useState('');
  const typed = useDeferredValue(search);
  const rows = useMemo(
    () => treeRows(index, draft.grants, accessMap(index, draft.grants.folders), { view: draft.view, search: typed, open: draft.open, touched: draft.touched }),
    [index, draft, typed],
  );
  const searching = typed.trim() !== '';
  const outside = draft.view === 'granted' && !searching ? index.roots.length - rows.length : 0;

  function show(view: TreeView) {
    setSearch('');
    onView(view);
  }

  return (
    <section aria-label={t('permissions.folders')} className="@container/editor wrap-anywhere rounded-md border border-seam bg-panel">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-seam px-3 py-2">
        <h2 className="me-auto text-control font-semibold">{t('permissions.folders')}</h2>
        <ViewSwitch view={draft.view} onView={show} />
        <span aria-hidden="true" className="hidden text-label text-muted @max-[260px]:block">{t('roles.find_folder')}</span>
        <SearchField label={t('roles.find_folder')} placeholder={t('roles.find_folder')} value={search} onChange={setSearch} className="min-w-0 max-w-80 flex-[1_1_200px] @max-[480px]:max-w-none @max-[480px]:basis-full" />
      </div>
      {rows.length > 0 ? (
        <FolderRows rows={rows} actions={actions} />
      ) : (
        <div className="px-4 py-7">
          <p className="max-w-[56ch] text-control text-ink-2 text-pretty">
            {searching ? fill(t('roles.no_folder_named'), { name: quoted(typed.trim()) }) : index.roots.length === 0 ? t('roles.no_folders_yet') : t('roles.grants_no_folder')}
          </p>
          {!searching && index.roots.length > 0 && (
            <Button className="mt-2 @max-[260px]:h-auto @max-[260px]:min-h-11 @max-[260px]:w-full @max-[260px]:whitespace-normal" onClick={() => show('all')}>
              {t('roles.show_all')}
            </Button>
          )}
        </div>
      )}
      <Foot outside={outside} onShowAll={() => show('all')} />
    </section>
  );
});
