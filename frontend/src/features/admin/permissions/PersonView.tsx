import { Link } from 'react-router';

import type { User, UserPermissions, WorkspaceDatabase, WrittenRole } from '../../../api/types';
import { errorMessage } from '../../../api/errors';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { PersonMark } from '../roles/PersonMark';
import type { FolderIndex } from '../roles/folderIndex';
import { combined, grantsOf } from '../roles/grants';
import { SentenceStrip } from '../roles/SentenceStrip';
import { useExtraChange, type ExtraChange } from './extraChange';
import { extrasOf } from './permissionInput';
import { PersonDatabases } from './PersonDatabases';
import { PersonFolders } from './PersonFolders';

export interface PersonData {
  user: User;
  permissions: UserPermissions;
  index: FolderIndex;
  databases: readonly WorkspaceDatabase[];
  roles: readonly WrittenRole[];
}

function Head({ user, roleName }: { user: User; roleName: string }) {
  const link = 'text-accent-text max-phone:py-2';
  return (
    <div className="mt-3.5 flex flex-wrap items-center gap-x-3.5 gap-y-2">
      <PersonMark name={user.name} email={user.email} size="lg" />
      <div className="min-w-0">
        <b className="block text-title font-semibold">{user.name === '' ? user.email : user.name}</b>
        <small dir="ltr" className="block truncate font-mono text-mono-small text-muted">
          {user.email}
        </small>
      </div>
      <div className="ms-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 text-control text-muted max-phone:ms-0 max-phone:basis-full">
        <span>
          {t('person.role_is')} <b className="text-ink">{roleName}</b>
        </span>
        {user.role_id !== null && (
          <Link to={`/settings/roles/${String(user.role_id)}`} className={link}>
            {t('person.open_role')}
          </Link>
        )}
        <Link to={`/settings/people?focus=${String(user.id)}`} className={link}>
          {t('roles.change_their_role')}
        </Link>
      </div>
    </div>
  );
}

function Status({ change }: { change: ExtraChange }) {
  if (change.error !== null) {
    return (
      <p role="alert" className="mt-2.5 flex items-center gap-2 text-label text-down">
        <Icon name="warn" size={14} />
        {errorMessage(change.error)}
      </p>
    );
  }
  return (
    change.done !== null && (
      <p role="status" className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-label text-up">
        <Icon name="check" size={14} />
        <span>{change.done.text}</span>
        <button type="button" disabled={change.pending} onClick={change.undo} className="rounded-sm px-2 py-0.5 text-ink-2 hover:bg-panel-2 hover:text-ink max-phone:py-2">
          {t('users.undo')}
        </button>
      </p>
    )
  );
}

/** What a person who is not an admin ends up with: the sentence, then the folders and databases it comes from. */
function Granted({ data, roleName }: { data: PersonData; roleName: string }) {
  const { user, permissions, index, databases } = data;
  const change = useExtraChange(user.id);
  const role = grantsOf(permissions.from_role);
  const extra = extrasOf(permissions);
  return (
    <>
      <SentenceStrip index={index} databases={databases} grants={combined(role, extra)} />
      <Status change={change} />
      <div className="mt-3.5 grid grid-cols-[minmax(0,1fr)_288px] items-start gap-4 max-sheet:grid-cols-1">
        <PersonFolders index={index} role={role} extra={extra} roleName={roleName} change={change} />
        <PersonDatabases databases={databases} role={role} extra={extra} change={change} />
      </div>
    </>
  );
}

export function PersonView({ data }: { data: PersonData }) {
  const { user, roles } = data;
  const written = user.role_id === null ? undefined : roles.find((role) => role.id === user.role_id);
  const roleName = written?.name ?? (user.role_id === null ? t(`role.${user.role}`) : t('users.role_written'));
  return (
    <>
      <Head user={user} roleName={roleName} />
      {user.role === 'admin' ? (
        <div className="mt-4 flex flex-col gap-2 rounded-md border border-seam bg-panel px-5 py-7">
          <h2 className="text-title font-semibold">{t('person.admin_title')}</h2>
          <p className="max-w-[60ch] text-control text-ink-2 text-pretty">{t('person.admin_text')}</p>
        </div>
      ) : (
        <Granted data={data} roleName={roleName} />
      )}
    </>
  );
}
