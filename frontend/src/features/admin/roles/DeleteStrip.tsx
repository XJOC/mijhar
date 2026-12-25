import { useEffect, useRef } from 'react';
import { Link } from 'react-router';

import type { User, WrittenRole } from '../../../api/types';
import { Button, buttonClass } from '../../../components/Button';
import { RequestError } from '../../../components/form';
import { Icon } from '../../../components/icons';
import { plural, t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { PersonMark } from './PersonMark';
import { quoted } from './sentence';

const STRIP = 'border-b border-grid bg-panel-2 px-5 pt-3 pb-3.5 max-phone:px-4 text-control last:border-b-0';

/** Focus starts on the safe button of whichever strip opened. */
function useSafeFocus() {
  const safe = useRef<HTMLButtonElement>(null);
  useEffect(() => safe.current?.focus(), []);
  return safe;
}

function Question({ text }: { text: string }) {
  return (
    <p className="flex items-start gap-2 text-pretty">
      <Icon name="warn" className="mt-1.25 text-warn" />
      <span>{text}</span>
    </p>
  );
}

/** A role someone holds is not deleted: who holds it, and the way to give each another. */
export function HeldStrip({ role, holders, onClose }: { role: WrittenRole; holders: readonly User[]; onClose: () => void }) {
  const close = useSafeFocus();
  return (
    <div role="alert" className={STRIP}>
      <Question text={fill(plural('roles.refuse', holders.length, String(holders.length)), { name: quoted(role.name) })} />
      <ul className="mt-2.5 grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-px overflow-hidden rounded-md border border-seam bg-seam max-phone:grid-cols-1">
        {holders.map((user) => (
          <li key={user.id} className="flex items-center gap-2.5 bg-panel px-2.5 py-2">
            <PersonMark name={user.name} email={user.email} />
            <span className="min-w-0 flex-1 leading-snug">
              <b className="flex flex-wrap items-center gap-2 font-medium">
                {user.name === '' ? user.email : user.name}
                {!user.is_active && <span className="rounded-xs border border-seam-strong px-1.5 text-label-small font-normal text-muted">{t('users.inactive')}</span>}
              </b>
              <small dir="ltr" className="block truncate text-label text-muted rtl:text-end">
                {user.email}
              </small>
            </span>
            <Link to={`/settings/people?focus=${String(user.id)}`} className="shrink-0 rounded-sm px-2 py-1 text-label text-ink-2 no-underline hover:bg-panel-2 hover:text-ink max-phone:py-2">
              {t('roles.change_their_role')}
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-2.5">
        <button ref={close} type="button" onClick={onClose} className={buttonClass()}>
          {t('action.close')}
        </button>
      </div>
    </div>
  );
}

interface ConfirmDeleteProps {
  role: WrittenRole;
  pending: boolean;
  error: unknown;
  onDelete: () => void;
  onClose: () => void;
}

export function ConfirmDelete({ role, pending, error, onDelete, onClose }: ConfirmDeleteProps) {
  const cancel = useSafeFocus();
  const question = fill(t('roles.confirm_delete'), { name: quoted(role.name) });
  return (
    <div role="group" aria-label={question} className={STRIP}>
      <Question text={question} />
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <Button variant="danger" disabled={pending} onClick={onDelete}>
          {t('roles.confirm_yes')}
        </Button>
        <Button ref={cancel} disabled={pending} onClick={onClose}>
          {t('action.cancel')}
        </Button>
        <RequestError error={error} />
      </div>
    </div>
  );
}
