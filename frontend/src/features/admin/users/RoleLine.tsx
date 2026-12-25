import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import type { User, WrittenRole } from '../../../api/types';
import { RequestError } from '../../../components/form';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { roleLabel } from '../roles/roleName';
import { quoted } from '../roles/sentence';
import { SettingLine } from '../SettingLine';
import { RoleSelect } from './RoleSelect';

const WAY = 'inline-flex min-h-control items-center font-medium text-accent-text hover:underline';

interface RoleLineProps {
  user: User;
  isSelf: boolean;
  roles: readonly WrittenRole[];
  /** What their role gives, in one line. */
  gives: string | undefined;
  showAccess: () => void;
  /** The role on its way to the server, while a save is out. */
  sending: number | null;
  error: unknown;
  /** The row a link asked for ("غيّر دوره"): it comes into view with the select focused. */
  focused: boolean;
  /** Saves the person with this role, then calls `done`. */
  save: (roleId: number, done: () => void) => void;
}

/** The one role, saved the moment it changes with the way back beside it, and what it gives under it. */
export function RoleLine({ user, isSelf, roles, gives, showAccess, sending, error, focused, save }: RoleLineProps) {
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
  // The select keeps the focus while a save is out, so it is not turned off: it holds what was picked, and takes nothing else.
  const pick = (roleId: number, previous: number | null) => sending === null && save(roleId, () => setWas(previous));
  const name = user.name === '' ? user.email : user.name;

  return (
    <SettingLine label={t('users.role')}>
      {isSelf ? (
        <span className="font-medium">{role && roleLabel(role)}</span>
      ) : (
        <span className="w-72 max-w-full max-phone:w-full">
          <RoleSelect
            ref={select} aria-label={fill(t('users.role_of'), { name })} aria-disabled={sending !== null}
            value={sending ?? user.role_id} roles={roles} onChange={(roleId) => pick(roleId, user.role_id)}
          />
        </span>
      )}
      {/* Under the select on a phone, and under the whole line where there is room beside it. */}
      <p className="basis-full text-label text-ink-2 text-pretty empty:hidden phone:order-1">{gives}</p>
      {role !== undefined && (
        <button type="button" aria-haspopup="dialog" aria-label={fill(t('users.access_of'), { name })} className={WAY} onClick={showAccess}>
          {t('users.show_access')}
        </button>
      )}
      {role !== undefined && !role.is_admin && (
        <Link to={`/settings/people/roles/${String(role.id)}`} className={WAY}>
          {t('users.open_role')}
        </Link>
      )}
      {was !== null && role !== undefined && (
        <p role="status" className="order-1 flex basis-full flex-wrap items-center gap-x-3 text-label text-up">
          {fill(t('users.role_changed'), { name: quoted(roleLabel(role)) })}
          <button
            type="button"
            onClick={() => {
              // This line goes once the role is back, so the focus moves to the role itself.
              select.current?.focus();
              pick(was, null);
            }}
            className={WAY}
          >
            {t('users.undo')}
          </button>
        </p>
      )}
      <RequestError error={error} />
    </SettingLine>
  );
}
