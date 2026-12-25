import { useEffect, useId, useRef, type ReactNode } from 'react';

import type { User } from '../../../api/types';
import { Icon } from '../../../components/icons';
import { t, type MessageKey } from '../../../i18n';
import { PersonMark } from '../roles/PersonMark';

/** What is out of the ordinary about a person. An active account with a way in is what is expected, and says nothing. */
export function personNotes(user: User): MessageKey[] {
  const notes: MessageKey[] = [];
  if (!user.is_active) notes.push('users.inactive');
  if (!user.has_password && !user.is_linked) notes.push('users.no_password');
  if (user.joined_by_sign_in) notes.push('users.joined_by_sign_in');
  return notes;
}

interface PersonRowProps {
  user: User;
  isSelf: boolean;
  /** The name of their role. */
  role: string;
  /** What the role gives, in one line. */
  gives: string | undefined;
  open: boolean;
  /** They were added a moment ago: the row comes into view with the focus on it. */
  added: boolean;
  onToggle: () => void;
  /** Their settings, while the row is open. */
  children: ReactNode;
}

const HEAD =
  'grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-5 py-3 text-start transition-colors duration-150 ease-standard hover:bg-panel-2 focus-visible:-outline-offset-2 phone:grid-cols-[auto_minmax(0,2fr)_minmax(0,3fr)_auto] max-phone:px-4';

/** One person on one line: who they are and what they may do. A press opens their settings under it. */
export function PersonRow({ user, isSelf, role, gives, open, added, onToggle, children }: PersonRowProps) {
  const head = useRef<HTMLButtonElement>(null);
  const settings = useId();
  useEffect(() => {
    if (added) {
      head.current?.scrollIntoView({ block: 'center' });
      head.current?.focus({ preventScroll: true });
    }
  }, [added]);

  return (
    <li>
      <h3>
        <button ref={head} type="button" aria-expanded={open} aria-controls={settings} onClick={onToggle} className={HEAD}>
          <PersonMark name={user.name} email={user.email} />
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-body font-semibold">
              <bdi className="wrap-anywhere">{user.name === '' ? user.email : user.name}</bdi>
              {isSelf && <span className="text-label font-normal whitespace-nowrap text-muted">({t('users.self')})</span>}
              {personNotes(user).map((note) => (
                <span key={note} className="rounded-xs border border-seam-strong px-1.5 text-label-small font-normal whitespace-nowrap text-ink-2">
                  {t(note)}
                </span>
              ))}
            </span>
            {user.name !== '' && (
              <bdi dir="ltr" className="block text-label font-normal text-muted wrap-anywhere rtl:text-end">
                {user.email}
              </bdi>
            )}
          </span>
          {/* Open, the role is in the first of the settings, where it is changed. */}
          <span className={`min-w-0 max-phone:col-start-2 max-phone:row-start-2 ${open ? 'max-phone:hidden phone:invisible' : ''}`}>
            <span className="block text-control font-medium max-phone:text-label max-phone:font-normal max-phone:text-ink-2">{role}</span>
            <span className="line-clamp-2 text-label font-normal text-muted max-phone:hidden">{gives}</span>
          </span>
          <Icon name="chevronDown" size={16} className={`text-muted transition-transform duration-200 ease-standard max-phone:col-start-3 max-phone:row-start-1 ${open ? 'rotate-180' : ''}`} />
        </button>
      </h3>
      <div id={settings} hidden={!open}>
        {open && children}
      </div>
    </li>
  );
}
