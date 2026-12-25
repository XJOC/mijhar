import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { Button, buttonClass } from '../../../components/Button';
import { FailedBox } from '../../../components/FailedBox';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { RowsLoading } from '../RowsLoading';
import { grantsOf } from './grants';
import { RoleListRow } from './RoleListRow';
import { oneLine, quoted } from './sentence';
import { useRoleData, type RoleData } from './useRoleData';

/** The server's limit on roles, the admin role among them. */
const MAX_ROLES = 500;
const CREATE_SIZE = 'max-phone:h-auto max-phone:min-h-11 max-phone:max-w-full max-phone:whitespace-normal';

function NewRole({ words }: { words: string }) {
  return (
    <Link to="/settings/people/roles/new" className={`${buttonClass('primary')} ${CREATE_SIZE} no-underline`}>
      <Icon name="plus" />
      {words}
    </Link>
  );
}

function Empty() {
  return (
    <div className="flex flex-col items-start gap-2 rounded-sheet bg-panel px-5 py-7 max-phone:px-4">
      <h3 className="text-title font-semibold">{t('roles.empty_title')}</h3>
      <p className="mb-1 max-w-[56ch] text-control text-ink-2 text-pretty">{t('roles.empty_text')}</p>
      <NewRole words={t('roles.first')} />
    </div>
  );
}

/** What became of a role deleted on its own page. It takes the focus, which was on that page. */
function Deleted({ name }: { name: string }) {
  const news = useRef<HTMLParagraphElement>(null);
  useEffect(() => news.current?.focus(), []);
  return (
    <p ref={news} tabIndex={-1} className="flex items-center gap-2 text-control text-up outline-none">
      <Icon name="check" size={16} />
      {fill(t('roles.deleted'), { name: quoted(name) })}
    </p>
  );
}

/** The roles, a line each: the written ones, then the admin role, which is ready-made. A press opens one. */
function Roles({ data }: { data: RoleData }) {
  const written = data.roles.filter((role) => !role.is_admin);
  return (
    <>
      {written.length === 0 && <Empty />}
      <ul aria-label={t('admin.roles')} className="divide-y divide-grid overflow-hidden rounded-sheet bg-panel">
        {[...written, ...data.roles.filter((role) => role.is_admin)].map((role) => (
          <RoleListRow
            key={role.id}
            role={role}
            gives={role.is_admin ? t('roles.ready.admin') : oneLine(data.index, data.databases, grantsOf(role))}
            holders={data.users.filter((user) => user.role_id === role.id)}
          />
        ))}
      </ul>
    </>
  );
}

function Header({ data }: { data: RoleData | null }) {
  const full = data !== null && data.roles.length >= MAX_ROLES;
  // With none written, the way to write the first is under the words that say what one is for.
  const some = data !== null && data.roles.some((role) => !role.is_admin);
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
      <p className="max-w-[78ch] text-control text-muted text-pretty">{t('roles.lede')}</p>
      {full && (
        <div className="flex flex-wrap items-center gap-2">
          <span id="roles-full" className="text-label text-muted">
            {t('roles.full')}
          </span>
          <Button className={CREATE_SIZE} disabled aria-describedby="roles-full">
            <Icon name="plus" />
            {t('roles.new')}
          </Button>
        </div>
      )}
      {some && !full && <NewRole words={t('roles.new')} />}
    </div>
  );
}

/** What each role gives and who holds it: the second view of the people and permissions page. */
export function RolesPage() {
  const loaded = useRoleData();
  const navigate = useNavigate();
  const [deleted] = useState((useLocation().state as { deleted?: string } | null)?.deleted);
  useEffect(() => {
    // The news is told once, so a reload of the page does not tell it again.
    if (deleted !== undefined) void navigate('.', { replace: true });
  }, [deleted, navigate]);
  return (
    <div className="flex min-w-0 flex-col gap-4 wrap-anywhere">
      <h2 className="sr-only">{t('admin.roles')}</h2>
      <Header data={loaded.status === 'ready' ? loaded.data : null} />
      {deleted !== undefined && <Deleted name={deleted} />}
      {loaded.status === 'loading' && <RowsLoading label={t('roles.loading')} />}
      {loaded.status === 'error' && <FailedBox title={t('roles.failed_title')} error={loaded.error} onRetry={loaded.retry} />}
      {loaded.status === 'ready' && <Roles data={loaded.data} />}
    </div>
  );
}
