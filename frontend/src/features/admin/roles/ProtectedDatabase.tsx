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
  if (scope === 'all') return t(grants.builderOnly.has(id) ? 'fieldRoles.builder' : 'fieldRoles.withSql');
  return t('fieldRow.review');
}

// Native tab scrolling can leave an in-view link underneath a sticky header.
export function revealSourceLink(link: Pick<HTMLElement, 'matches' | 'scrollIntoView'>) {
  if (link.matches(':focus-visible')) link.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export function ProtectedDatabase({ database, grants }: { database: RoleDatabaseView; grants: Grants }) {
  return (
    <div className="min-w-0 basis-full text-control wrap-anywhere">
      {database.field_suspended && <p className="font-medium text-warn">{t('fieldRow.unavailable')}</p>}
      <p>{grantLabel(database.id, grants)}</p>
      {database.kind === 'mysql' && (
        <Link
          to={`/settings/databases/${String(database.id)}/fields`}
          onFocus={(event) => revealSourceLink(event.currentTarget)}
          className="inline-flex min-h-11 max-w-full scroll-mt-[50vh] scroll-mb-2 items-center font-medium text-accent-text hover:underline max-phone:scroll-mt-16 max-phone:scroll-mb-28 max-[320px]:scroll-mt-28"
        >
          {t('fieldNav.title')}
          <span className="sr-only"> {database.name}</span>
        </Link>
      )}
    </div>
  );
}
