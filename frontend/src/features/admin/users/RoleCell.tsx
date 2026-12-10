import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import type { User, UserUpdate, WrittenRole } from '../../../api/types';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { roleLabel } from '../roles/roleName';
import { quoted } from '../roles/sentence';
import { RoleSelect } from './RoleSelect';
import { userUpdate } from './userInput';

interface RoleCellProps {
  user: User;
  roles: readonly WrittenRole[];
  /** What their role gives, in one line. */
  gives: string | undefined;
  locked: boolean;
  hint: string | undefined;
  /** The row a link asked for ("غيّر دوره"): it comes into view with the select focused. */
  focused: boolean;
  /** Saves the person with this change, then calls `done`. */
  save: (body: UserUpdate, done: () => void) => void;
}

/** The one role, saved the moment it changes with the way back on the row, and what it gives under it. */
export function RoleCell({ user, roles, gives, locked, hint, focused, save }: RoleCellProps) {
  const select = useRef<HTMLSelectElement>(null);
  /** The role before the last change, while it can still be taken back. */
  const [was, setWas] = useState<number | null>(null);
  useEffect(() => {
    if (focused) {
      select.current?.scrollIntoView({ block: 'center' });
      select.current?.focus({ preventScroll: true });
    }
  }, [focused]);

  const role = roles.find((item) => item.id === user.role_id);
  const set = (roleId: number, previous: number | null) => save(userUpdate(user, { role_id: roleId }), () => setWas(previous));
  const name = user.name === '' ? user.email : user.name;

  return (
    <div className="flex w-72 flex-col items-start gap-1 max-sheet:w-60 max-phone:w-full">
      <span className="w-47 max-sheet:w-full max-phone:w-full">
        <RoleSelect ref={select} aria-label={fill(t('users.role_of'), { name })} value={user.role_id} roles={roles} disabled={locked} title={hint} onChange={(roleId) => set(roleId, user.role_id)} />
      </span>
      <p className="text-label-small text-muted text-pretty">
        {gives}
        {role !== undefined && !role.is_admin && (
          <>
            {' '}
            <Link to={`/settings/people/roles/${String(role.id)}`} className="whitespace-nowrap text-accent-text max-phone:inline-block max-phone:py-2">
              {t('users.open_role')}
            </Link>
          </>
        )}
      </p>
      {was !== null && role !== undefined && (
        <p role="status" className="flex flex-wrap items-center gap-x-2 text-label text-up">
          {fill(t('users.role_changed'), { name: quoted(roleLabel(role)) })}
          <button type="button" disabled={locked} onClick={() => set(was, null)} className="rounded-sm px-2 py-0.5 text-ink-2 hover:bg-panel-2 hover:text-ink max-phone:py-2">
            {t('users.undo')}
          </button>
        </p>
      )}
    </div>
  );
}
