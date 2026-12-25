import { useId, type Ref } from 'react';

import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t, type MessageKey } from '../../../i18n';
import { MAX_ROLE_NAME } from './roleName';

export interface SaveActions {
  /** What a save would do, or why it cannot yet. */
  note: string;
  /** The name is missing or wrong, or a save is on its way. */
  off: boolean;
  changed: boolean;
  onSave: () => void;
  onCancel: () => void;
}

export function SaveButtons({ off, changed, onSave, onCancel, className = '' }: Omit<SaveActions, 'note'> & { className?: string }) {
  return (
    <>
      <Button className={className} onClick={onCancel}>
        {t('action.cancel')}
      </Button>
      {/* Not `disabled`: a click on an off button puts the focus on the name it is waiting for. */}
      <Button variant={changed ? 'primary' : 'secondary'} aria-disabled={off} className={`aria-disabled:cursor-default aria-disabled:opacity-60 ${className}`} onClick={onSave}>
        {t('roles.save')}
      </Button>
    </>
  );
}

interface RoleHeaderProps extends SaveActions {
  name: string;
  error: MessageKey | null;
  inputRef: Ref<HTMLInputElement>;
  onName: (name: string) => void;
}

/** The name as the page's title, with its count, and at the end the note and the two buttons. */
export function RoleHeader({ name, error, inputRef, onName, note, ...actions }: RoleHeaderProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
        <div className="flex min-w-0 flex-[1_1_280px] items-center gap-2.5 max-phone:basis-full max-[320px]:flex-col max-[320px]:items-end max-[320px]:gap-1">
          <label htmlFor={id} className="sr-only">
            {t('roles.name')}
          </label>
          <input
            id={id}
            ref={inputRef}
            value={name}
            maxLength={MAX_ROLE_NAME}
            autoComplete="off"
            placeholder={t('roles.name_hint')}
            aria-invalid={error !== null}
            aria-describedby={error === null ? undefined : errorId}
            onChange={(event) => onName(event.target.value)}
            className="h-10.5 min-w-0 flex-[0_1_380px] rounded-md border border-seam-strong bg-panel px-2.5 text-headline font-bold text-ellipsis text-ink outline-none placeholder:font-medium placeholder:text-muted max-phone:placeholder:text-title hover:border-muted focus:border-accent aria-[invalid=true]:border-down max-phone:h-11 max-phone:flex-auto max-[320px]:w-full"
          />
          <span className="shrink-0 font-figure text-figure-small whitespace-nowrap text-muted">
            <bdi dir="ltr">{`${String(name.length)}/${String(MAX_ROLE_NAME)}`}</bdi>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-phone:hidden">
          <span role="status" className="text-label text-muted">
            {note}
          </span>
          <SaveButtons {...actions} />
        </div>
      </div>
      {error !== null && (
        <p id={errorId} className="mt-1 flex items-center gap-1.5 text-label text-down">
          <Icon name="warn" size={16} />
          <span>{t(error)}</span>
        </p>
      )}
    </>
  );
}
