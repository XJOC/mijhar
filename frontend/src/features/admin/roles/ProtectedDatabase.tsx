import { Link } from 'react-router';

import { t } from '../../../i18n';
import type { Grants } from './grants';
import type { RoleDatabaseView } from './useRoleData';

// The workspace scope identifies a protected source, but belongs to the administrator.
export function isProtected(database: RoleDatabaseView, grants: Grants) {
  return database.field_suspended === true || database.field_scope !== undefined || grants.scopes?.has(database.id) === true;
}

function grantLabel(id: number, grants: Grants) {
  if (!grants.databases.has(id)) return t('fieldRow.none');
  const scope = grants.scopes?.get(id);
  if (scope === 'selected') return t('fieldRow.selected');
  if (scope === 'all') return t(grants.builderOnly.has(id) ? 'fieldRow.builder' : 'fieldRow.sql');
  return t('fieldRow.review');
}

export function ProtectedDatabase({ database, grants }: { database: RoleDatabaseView; grants: Grants }) {
  return (
    <div className="basis-full text-control">
      {database.field_suspended && <p className="font-medium text-warn">{t('fieldRow.unavailable')}</p>}
      <p>{grantLabel(database.id, grants)}</p>
      {database.kind === 'mysql' && (
        <Link className="inline-flex min-h-11 items-center font-medium text-accent-text hover:underline" to={`/settings/databases/${String(database.id)}/fields`}>
          {t('fieldRow.manage')}
          <span className="sr-only"> {database.name}</span>
        </Link>
      )}
    </div>
  );
}
