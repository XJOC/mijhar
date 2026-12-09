import { useEffect, useId, useRef, useState } from 'react';

import { Button } from '../../components/Button';
import { RequestError } from '../../components/form';
import { Icon } from '../../components/icons';
import { plural, t } from '../../i18n';
import { usePeekDashboard } from '../dashboards/useDashboard';
import { Monogram } from '../workspace/Monogram';
import type { Placed } from './browseModel';
import { cardsReading, moveChoices, type ProjectChoices } from './moveModel';

interface MoveDialogProps {
  /** The dashboard to move, with its project and folder. */
  placed: Placed;
  projects: Parameters<typeof moveChoices>[0];
  pending: boolean;
  error: unknown;
  onMove: (folderId: number) => void;
  onClose: () => void;
}

const ROW =
  'flex min-h-9 w-full items-center gap-2 rounded-sm px-2.5 text-start text-control text-ink transition-colors duration-150 ease-standard hover:bg-panel-2 aria-checked:bg-accent-wash aria-checked:font-medium aria-disabled:cursor-default aria-disabled:text-muted aria-disabled:hover:bg-transparent max-phone:min-h-11';

function FilterBox({ text, onChange }: { text: string; onChange: (text: string) => void }) {
  return (
      <div className="px-4.5">
        <label className="flex h-8 items-center gap-2 rounded-sm border border-seam bg-bg ps-2.5 pe-2 text-muted focus-within:border-accent max-phone:h-10">
          <Icon name="search" />
          <input
            type="search"
            value={text}
            onChange={(event) => onChange(event.target.value)}
            aria-label={t('browse.move_filter')}
            placeholder={t('browse.move_filter')}
            className="min-w-0 flex-1 bg-transparent text-control text-ink outline-none placeholder:text-muted"
          />
        </label>
      </div>
  );
}

function FolderList({ choices, chosen, onChoose }: { choices: ProjectChoices[]; chosen: number | null; onChoose: (id: number) => void }) {
  return (
      <div role="radiogroup" aria-label={t('browse.move_folders')} className="mt-2 max-h-80 overflow-auto px-2.5 pb-2">
        {choices.length === 0 && <p className="px-2 py-4 text-control text-muted">{t('tree.no_match')}</p>}
        {choices.map((group) => (
          <div key={group.project.id} className="mt-1.5">
            <div className="flex items-center gap-2 px-2.5 py-1 text-label text-muted">
              <Monogram name={group.project.name} />
              <span className="truncate">{group.project.name}</span>
            </div>
            {group.folders.map(({ folder, current }) => (
              <button
                key={folder.id}
                type="button"
                role="radio"
                aria-checked={folder.id === chosen}
                aria-disabled={current}
                onClick={() => !current && onChoose(folder.id)}
                className={ROW}
              >
                <Icon name="folder" className="text-muted" />
                <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                {current && <span className="text-label-small text-muted">{t('browse.move_current')}</span>}
                {folder.id === chosen && <Icon name="check" className="text-accent-text" />}
              </button>
            ))}
          </div>
        ))}
      </div>
  );
}

/**
 * The folder picker: a filter field, then the folders under each project, the
 * current one shown but not chosen. Moving to another project says so in the
 * foot, and warns when cards of the dashboard still read the old project's database.
 */
export function MoveDialog({ placed, projects, pending, error, onMove, onClose }: MoveDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<number | null>(null);
  const titleId = useId();
  const choices = moveChoices(projects, placed.folder.id, text);
  const target = choices.flatMap((group) => group.folders.map((choice) => ({ ...choice, project: group.project }))).find((choice) => choice.folder.id === chosen);
  const otherProject = target !== undefined && target.project.id !== placed.project.id;
  // The cards' databases are known only from the dashboard itself, so it is read when the choice makes it matter.
  const board = usePeekDashboard(placed.dashboard.id, otherProject);
  const reading = otherProject && board.data !== undefined ? cardsReading(board.data.widgets, placed.project.id) : 0;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) {
          onClose();
        }
      }}
      className="m-auto w-full max-w-115 rounded-md border border-seam-strong bg-panel p-0 text-ink backdrop:backdrop-brightness-50 max-phone:mt-auto max-phone:mb-0 max-phone:max-w-none max-phone:rounded-t-sheet max-phone:rounded-b-none"
    >
      <div className="flex flex-col gap-1 px-4.5 pt-4.5 pb-3">
        <h2 id={titleId} className="text-title font-semibold">
          {t('browse.move_title').replace('{name}', placed.dashboard.title)}
        </h2>
        <p className="text-label text-muted">{t('browse.move_hint')}</p>
      </div>
      <FilterBox text={text} onChange={setText} />
      <FolderList choices={choices} chosen={chosen} onChoose={setChosen} />
      <div className="flex flex-wrap items-center gap-2 border-t border-seam px-4.5 py-3">
        <p role="status" className="min-w-0 basis-full text-label text-muted">
          {otherProject && <span>{t('browse.move_other_project').replace('{project}', target.project.name)}</span>}
          {reading > 0 && (
            <span className="block text-warn">
              {plural('browse.move_reads_old', reading, String(reading)).replace('{project}', placed.project.name)}
            </span>
          )}
        </p>
        <RequestError error={error} />
        <span className="flex-1" />
        <Button disabled={pending} onClick={onClose}>
          {t('action.cancel')}
        </Button>
        <Button variant="primary" disabled={chosen === null || pending} onClick={() => chosen !== null && onMove(chosen)}>
          {pending ? t('form.saving') : t('browse.move')}
        </Button>
      </div>
    </dialog>
  );
}
