import { useDeferredValue, useRef, useState } from 'react';

import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import type { FolderIndex } from '../roles/folderIndex';
import { combined, type Grants } from '../roles/grants';
import { SearchField } from '../roles/SearchField';
import { quoted, quotedList } from '../roles/sentence';
import type { ExtraChange } from './extraChange';
import { FolderPicker } from './FolderPicker';
import { GrantTree } from './GrantTree';
import { choices, highestChosen, pointRows, whys } from './personAccess';
import { WhyList } from './WhyList';

interface PersonFoldersProps {
  index: FolderIndex;
  role: Grants;
  extra: Grants;
  /** The person's role as it is named, built-in ones too. */
  roleName: string;
  change: ExtraChange;
}

/** What a search answers, in place of the tree. */
function Answers({ index, role, extra, roleName, change, search, onAdd }: PersonFoldersProps & { search: string; onAdd: (id: number, name: string) => void }) {
  const found = whys(index, role, extra, search);
  if (found.total === 0) {
    return <p className="px-4 py-7 text-control text-ink-2">{fill(t('roles.no_folder_named'), { name: quoted(search.trim()) })}</p>;
  }
  return (
    <>
      <WhyList whys={found.shown} roleName={roleName} busy={change.pending} onAdd={onAdd} />
      {found.total > found.shown.length && (
        <p className="border-t border-seam px-3.5 py-2.5 text-label text-muted">{fill(t('person.hits_more'), { shown: String(found.shown.length), count: String(found.total) })}</p>
      )}
    </>
  );
}

/** The folders of one person: the grant points with their sources, a search that answers why, and adding. */
export function PersonFolders(props: PersonFoldersProps) {
  const { index, role, extra, roleName, change } = props;
  const [search, setSearch] = useState('');
  const typed = useDeferredValue(search);
  const [picking, setPicking] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const rows = pointRows(index, role, extra);
  const searching = typed.trim() !== '';

  const remove = (id: number, name: string) => change.save([{ kind: 'folder', id, grant: false }], fill(t('person.removed_folder'), { name: quoted(name) }));
  const addOne = (id: number, name: string) => change.save([{ kind: 'folder', id, grant: true }], fill(t('person.added_folders'), { names: quoted(name) }));

  function addChosen(chosen: ReadonlySet<number>) {
    const added = highestChosen(index, chosen);
    const names = added.length > 2 ? plural('roles.lost_folders', added.length, String(added.length)) : quotedList(added.map((id) => index.nodes.get(id)?.name ?? ''));
    close();
    change.save(added.map((id) => ({ kind: 'folder', id, grant: true })), fill(t('person.added_folders'), { names }));
  }

  function close() {
    setPicking(false);
    opener.current?.focus();
  }

  return (
    <section aria-label={t('permissions.folders')} className="@container rounded-md border border-seam bg-panel">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-seam px-3 py-2">
        <h2 className="me-auto text-control font-semibold">{t('permissions.folders')}</h2>
        <SearchField label={t('roles.find_folder')} placeholder={t('person.find')} value={search} onChange={setSearch} className="max-w-115 flex-[1_1_200px] @max-[480px]:max-w-none @max-[480px]:basis-full" />
      </div>
      {searching ? (
        <Answers {...props} search={typed} onAdd={addOne} />
      ) : rows.length > 0 ? (
        <GrantTree rows={rows} busy={change.pending} onRemove={remove} />
      ) : (
        <div className="flex flex-col gap-2 px-4 py-7">
          <h3 className="text-control font-semibold">{t('person.empty_title')}</h3>
          <p className="max-w-[56ch] text-control text-ink-2 text-pretty">{fill(t('person.empty_text'), { name: quoted(roleName) })}</p>
        </div>
      )}
      {!searching && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-seam px-3.5 py-2.5 text-label text-muted">
          <Button ref={opener} aria-haspopup="dialog" disabled={change.pending || index.roots.length === 0} className="max-phone:h-10" onClick={() => setPicking(true)}>
            <Icon name="plus" />
            {t('person.add_folder')}
          </Button>
          <span>{t('person.add_note')}</span>
        </div>
      )}
      {picking && <FolderPicker choices={choices(index, combined(role, extra))} onAdd={addChosen} onClose={close} />}
    </section>
  );
}
