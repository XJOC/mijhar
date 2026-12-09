import { apiSend } from '../../../api/client';
import type { DatabaseGrant, WorkspaceDatabase } from '../../../api/types';
import { Checkbox, RequestError } from '../../../components/form';
import { t } from '../../../i18n';
import { adminKeys, useAdminMutation } from '../adminQueries';

function Row({ userId, database, granted }: { userId: number; database: WorkspaceDatabase; granted: boolean }) {
  const toggle = useAdminMutation(
    (grant: boolean) =>
      grant
        ? apiSend<DatabaseGrant>('POST', '/admin/permissions/databases', { user_id: userId, project_id: database.id } satisfies DatabaseGrant)
        : apiSend<never>('DELETE', `/admin/permissions/databases/${String(userId)}/${String(database.id)}`),
    [adminKeys.permissions(userId)],
  );
  return (
    <li className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-1 py-1">
      <span className="min-w-40 flex-1 truncate text-control">
        {database.name}
        {!database.is_active && <span className="ms-2 text-label text-down">{t('projects.inactive')}</span>}
      </span>
      <Checkbox
        label={t('permissions.can_browse_tables')}
        name={`${t('permissions.can_browse_tables')}: ${database.name}`}
        checked={granted}
        disabled={toggle.isPending}
        onChange={(checked) => toggle.mutate(checked)}
      />
      <RequestError error={toggle.error} />
    </li>
  );
}

/** Browsing is a grant on the database itself, whatever folders the person sees. */
export function DatabaseGrants({ userId, databases, granted }: { userId: number; databases: readonly WorkspaceDatabase[]; granted: ReadonlySet<number> }) {
  return (
    <ul className="flex flex-col divide-y divide-seam">
      {databases.map((database) => (
        <Row key={database.id} userId={userId} database={database} granted={granted.has(database.id)} />
      ))}
    </ul>
  );
}
