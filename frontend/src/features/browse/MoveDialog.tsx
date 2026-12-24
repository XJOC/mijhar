import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { ApiError } from '../../api/client';
import type { WorkspaceFolder } from '../../api/types';
import { Button } from '../../components/Button';
import { RequestError } from '../../components/form';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { Monogram } from '../workspace/Monogram';
import { folderChoices, type FolderChoice } from './moveModel';

/** The choice of moving a folder to the top, as a project of its own. */
export const TOP = 'top';
export type Destination = number | typeof TOP;

interface MoveDialogProps {
  title: string;
  hint: string;
  projects: readonly WorkspaceFolder[];
  /** The folder the thing sits in now; null for a project. */
  current: number | null;
  /** Hidden with everything under it. */
  without?: number | null;
  /** Offer "a project of its own", for moving a folder. */
  offerTop?: boolean;
  /** Which folders may be chosen; all of them when left out. */
  choosable?: ((folder: WorkspaceFolder) => boolean) | undefined;
  /** Said in place of the server's sentence when a lock holds the move. */
  lockedText?: string;
  /** What the choice means, under the list. */
  note: (chosen: Destination) => string | null;
  pending: boolean;
  error: unknown;
  onMove: (chosen: Destination) => void;
  onClose: () => void;
}

const ROW =
  'flex min-h-field w-full items-center gap-2 rounded-sm pe-2.5 text-start text-control text-ink transition-colors duration-150 ease-standard hover:bg-panel-2 aria-checked:bg-accent-wash aria-checked:font-medium aria-disabled:cursor-default aria-disabled:text-muted aria-disabled:hover:bg-transparent max-phone:min-h-11';

/** One level of the tree, in pixels of indent. */
const INDENT = 18;

function FilterBox({ text, onChange }: { text: string; onChange: (text: string) => void }) {
  return (
    <div className="px-4.5">
      <label className="flex h-control items-center gap-2 rounded-sm border border-seam-strong bg-panel ps-2.5 pe-2 text-muted focus-within:border-accent max-phone:h-10">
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

interface ChoiceRowProps {
  checked: boolean;
  current: boolean;
  /** Only the way to a folder under it. */
  closed?: boolean;
  depth: number;
  onChoose: () => void;
  children: ReactNode;
}

function ChoiceRow({ checked, current, closed = false, depth, onChoose, children }: ChoiceRowProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      aria-disabled={current || closed}
      onClick={() => !current && !closed && onChoose()}
      style={{ paddingInlineStart: `${String(10 + depth * INDENT)}px` }}
      className={ROW}
    >
      {children}
      {current && <span className="text-label-small text-muted">{t('browse.move_current')}</span>}
      {checked && <Icon name="check" className="text-accent-text" />}
    </button>
  );
}

function FolderList({ choices, top, chosen, onChoose }: { choices: FolderChoice[]; top: { current: boolean } | null; chosen: Destination | null; onChoose: (id: Destination) => void }) {
  return (
    <div role="radiogroup" aria-label={t('browse.move_folders')} className="mt-2 max-h-80 overflow-auto px-2.5 pb-2">
      {top !== null && (
        <ChoiceRow checked={chosen === TOP} current={top.current} depth={0} onChoose={() => onChoose(TOP)}>
          <Icon name="home" className="text-muted" />
          <span className="min-w-0 flex-1 truncate">{t('browse.move_top')}</span>
        </ChoiceRow>
      )}
      {choices.length === 0 && <p className="px-2 py-4 text-control text-muted">{t('tree.no_match')}</p>}
      {choices.map((choice) => (
        <ChoiceRow key={choice.id} checked={chosen === choice.id} current={choice.current} closed={choice.closed} depth={choice.depth} onChoose={() => onChoose(choice.id)}>
          {choice.depth === 0 ? <Monogram name={choice.name} /> : <Icon name="folder" className="shrink-0 text-muted" />}
          <span className="min-w-0 flex-1 truncate">{choice.name}</span>
        </ChoiceRow>
      ))}
    </div>
  );
}

/**
 * The folder picker: a filter field, then the folder tree, where the current
 * place is shown but not chosen and a folder being moved is left out with what
 * is in it.
 */
export function MoveDialog({ title, hint, projects, current, without = null, offerTop = false, choosable, lockedText, note, pending, error, onMove, onClose }: MoveDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<Destination | null>(null);
  const titleId = useId();
  const choices = folderChoices(projects, { current, without, text, choosable });
  const meaning = chosen === null ? null : note(chosen);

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
          {title}
        </h2>
        <p className="text-label text-muted">{hint}</p>
      </div>
      <FilterBox text={text} onChange={setText} />
      <FolderList choices={choices} top={offerTop ? { current: current === null } : null} chosen={chosen} onChoose={setChosen} />
      <div className="flex flex-wrap items-center gap-2 border-t border-seam px-4.5 py-3">
        <p role="status" className="min-w-0 basis-full text-label text-muted">
          {meaning}
        </p>
        {lockedText !== undefined && error instanceof ApiError && error.code === 'edit_locked' ? (
          <span role="alert" className="text-control text-down text-pretty">
            {lockedText}
          </span>
        ) : (
          <RequestError error={error} />
        )}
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
