import { useEffect, useId, useRef, useState } from 'react';

import { Button } from '../../../components/Button';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { SearchField } from '../roles/SearchField';
import { quoted } from '../roles/sentence';
import { matchesName } from '../roles/treeRows';
import type { Choice } from './personAccess';

function Option({ choice, checked, onToggle }: { choice: Choice; checked: boolean; onToggle: () => void }) {
  const { node, seen } = choice;
  return (
    <label style={{ paddingInlineStart: `${String(10 + node.depth * 20)}px` }} className="grid min-h-9 cursor-pointer grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-sm pe-2.5 text-control hover:bg-panel-2 max-phone:min-h-12">
      <input type="checkbox" checked={seen || checked} disabled={seen} onChange={onToggle} className="size-4 accent-accent" />
      <span className="min-w-0 wrap-anywhere">{node.name}</span>
      {seen && <span className="text-label-small text-muted">{t(node.under > 0 ? 'person.seen_all' : 'person.seen')}</span>}
    </label>
  );
}

/** Every folder, indented as it nests; what the person already sees is ticked and fixed. */
export function FolderPicker({ choices, onAdd, onClose }: { choices: readonly Choice[]; onAdd: (chosen: ReadonlySet<number>) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const listed = choices.filter((choice) => matchesName(choice.node.name, search));
  useEffect(() => dialog.current?.showModal(), []);

  function toggle(id: number) {
    const next = new Set(chosen);
    if (!next.delete(id)) {
      next.add(id);
    }
    setChosen(next);
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto w-full max-w-100 rounded-md border border-seam-strong bg-panel p-0 text-ink backdrop:backdrop-brightness-50 max-phone:mt-auto max-phone:mb-0 max-phone:max-w-none max-phone:rounded-t-sheet max-phone:rounded-b-none"
    >
      <div className="border-b border-seam px-3 py-2.5">
        <h2 id={titleId} className="text-control font-semibold">
          {t('person.add_folder')}
        </h2>
        <p className="text-label-small text-muted">{t('person.picker_sub')}</p>
      </div>
      <SearchField label={t('person.picker_search')} placeholder={t('person.picker_search')} value={search} onChange={setSearch} className="mx-2 mt-2 mb-1" />
      <div className="max-h-80 overflow-auto p-1">
        {listed.map((choice) => (
          <Option key={choice.node.id} choice={choice} checked={chosen.has(choice.node.id)} onToggle={() => toggle(choice.node.id)} />
        ))}
        {listed.length === 0 && <p className="px-2.5 py-3 text-control text-muted">{fill(t('roles.no_folder_named'), { name: quoted(search.trim()) })}</p>}
      </div>
      <div className="flex items-center gap-2 border-t border-seam px-3 py-2.5">
        <span role="status" className="me-auto text-label text-muted">
          {chosen.size === 0 ? t('person.picked_none') : fill(t('person.picked'), { count: String(chosen.size) })}
        </span>
        <Button className="max-phone:h-11" onClick={onClose}>
          {t('action.cancel')}
        </Button>
        <Button variant="primary" className="max-phone:h-11" disabled={chosen.size === 0} onClick={() => onAdd(chosen)}>
          {t('person.add')}
        </Button>
      </div>
    </dialog>
  );
}
