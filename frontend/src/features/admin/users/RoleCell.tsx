import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import type { User, UserUpdate, WrittenRole } from '../../../api/types';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { quoted } from '../roles/sentence';
import { RoleSelect } from './RoleSelect';
import { choiceOf, ROLE_LABELS, roleFields, userUpdate, type RoleChoice } from './userInput';

interface RoleCellProps {
  user: User;
  roles: readonly WrittenRole[];
  locked: boolean;
  hint: string | undefined;
  /** The row a link asked for ("غيّر دوره"): it comes into view with the select focused. */
  focused: boolean;
  /** Saves the person with this change, then calls `done`. */
  save: (body: UserUpdate, done: () => void) => void;
}

function roleName(choice: RoleChoice, roles: readonly WrittenRole[]): string {
  if (typeof choice === 'string') {
    return t(ROLE_LABELS[choice]);
  }
  return roles.find((role) => role.id === choice)?.name ?? t('users.role_written');
}

/** The role, saved the moment it changes, with the way back on the row; and the door to what the person sees. */
export function RoleCell({ user, roles, locked, hint, focused, save }: RoleCellProps) {
  const select = useRef<HTMLSelectElement>(null);
  /** The role before the last change, while it can still be taken back. */
  const [was, setWas] = useState<RoleChoice | null>(null);
  useEffect(() => {
    if (focused) {
      select.current?.scrollIntoView({ block: 'center' });
      select.current?.focus({ preventScroll: true });
    }
  }, [focused]);

  const current = choiceOf(user);
  const set = (choice: RoleChoice, previous: RoleChoice | null) => save(userUpdate(user, roleFields(choice)), () => setWas(previous));

  return (
    <div className="flex w-67 flex-wrap items-center gap-x-2.5 gap-y-1 max-sheet:w-60 max-phone:w-full">
      <span className="w-47 max-sheet:w-40 max-phone:min-w-0 max-phone:flex-1">
        <RoleSelect ref={select} aria-label={fill(t('users.role_of'), { name: user.name === '' ? user.email : user.name })} value={current} roles={roles} disabled={locked} title={hint} onChange={(choice) => set(choice, current)} />
      </span>
      <Link to={`/settings/permissions?user=${String(user.id)}`} aria-label={fill(t('users.what_sees_of'), { name: user.name === '' ? user.email : user.name })} className="whitespace-nowrap text-label text-accent-text max-phone:py-2">
        {t('users.what_sees')}
      </Link>
      {was !== null && (
        <p role="status" className="flex basis-full flex-wrap items-center gap-x-2 text-label text-up">
          {fill(t('users.role_changed'), { name: quoted(roleName(current, roles)) })}
          <button type="button" disabled={locked} onClick={() => set(was, null)} className="rounded-sm px-2 py-0.5 text-ink-2 hover:bg-panel-2 hover:text-ink max-phone:py-2">
            {t('users.undo')}
          </button>
        </p>
      )}
    </div>
  );
}
