import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import { ApiError, apiSend } from '../../../api/client';
import type { WrittenRole } from '../../../api/types';
import { Button, buttonClass } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { SkeletonBar } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { AssistantPolicy } from '../../assistant/Policy';
import { adminKeys, useAdminMutation } from '../adminQueries';
import { ConfirmDelete, HeldStrip } from './DeleteStrip';
import { FailedBox } from './FailedBox';
import { grantsOf } from './grants';
import { ReadyRow, RoleListRow } from './RoleListRow';
import { roleLabel } from './roleName';
import { oneLine, quoted } from './sentence';
import { useRoleData, type RoleData } from './useRoleData';

/** The server's limit on roles, the admin role among them. */
const MAX_ROLES = 500;
const CREATE_SIZE = 'max-phone:h-auto max-phone:min-h-11 max-phone:max-w-full max-phone:whitespace-normal';

function Group({ title, note, label, children }: { title: string; note: ReactNode; label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="mt-4 rounded-md border border-seam bg-panel">
      <div className="flex min-h-field flex-wrap items-center gap-x-2 rounded-t-md border-b border-seam bg-bg/50 px-4 text-label text-muted max-phone:px-3">
        <b className="font-semibold text-ink">{title}</b>
        <span className="ms-auto">{note}</span>
      </div>
      {children}
    </section>
  );
}

function Empty() {
  return (
    <div className="flex flex-col items-start gap-2 px-4 py-7">
      <h3 className="text-control font-semibold">{t('roles.empty_title')}</h3>
      <p className="max-w-[56ch] text-control text-ink-2 text-pretty">{t('roles.empty_text')}</p>
      <Link to="/settings/people/roles/new" className={`${buttonClass()} ${CREATE_SIZE} no-underline`}>
        <Icon name="plus" />
        {t('roles.first')}
      </Link>
    </div>
  );
}

/** Which row's delete strip is open, and the request behind it. */
function useDeletion() {
  const client = useQueryClient();
  const [open, setOpen] = useState<number | null>(null);
  const [deleted, setDeleted] = useState<string | null>(null);
  // A role someone got after the strip opened answers 409; the refetch then shows who.
  const remove = useAdminMutation((role: WrittenRole) => apiSend<never>('DELETE', `/admin/roles/${String(role.id)}`), [adminKeys.roles]);
  return {
    open,
    deleted,
    remove,
    toggle: (id: number) => {
      remove.reset();
      setDeleted(null);
      setOpen((current) => (current === id ? null : id));
    },
    close: (id: number) => {
      setOpen(null);
      document.querySelector<HTMLElement>(`[data-delete-role="${String(id)}"]`)?.focus();
    },
    run: (role: WrittenRole) =>
      remove.mutate(role, {
        onSuccess: () => {
          setOpen(null);
          setDeleted(role.name);
        },
        onError: (error) => {
          if (error instanceof ApiError && (error.status === 409 || error.status === 404)) {
            void client.invalidateQueries({ queryKey: adminKeys.users });
            void client.invalidateQueries({ queryKey: adminKeys.roles });
          }
        },
      }),
  };
}

function Written({ data, deletion }: { data: RoleData; deletion: ReturnType<typeof useDeletion> }) {
  const written = data.roles.filter((role) => !role.is_admin);
  if (written.length === 0) {
    return <Empty />;
  }
  return written.map((role) => {
    const holders = data.users.filter((user) => user.role_id === role.id);
    const open = deletion.open === role.id;
    return (
      <div key={role.id} className="border-b border-grid last:border-b-0">
        <RoleListRow sharing={<AssistantPolicy data={data} role={role} />} id={role.id} name={role.name} gives={oneLine(data.index, data.databases, grantsOf(role))} holders={holders} deleting={open} onDelete={() => deletion.toggle(role.id)} />
        {open && holders.length > 0 && <HeldStrip role={role} holders={holders} onClose={() => deletion.close(role.id)} />}
        {open && holders.length === 0 && (
          <ConfirmDelete role={role} pending={deletion.remove.isPending} error={deletion.remove.error} onDelete={() => deletion.run(role)} onClose={() => deletion.close(role.id)} />
        )}
      </div>
    );
  });
}

function Lists({ data }: { data: RoleData }) {
  const deletion = useDeletion();
  const written = data.roles.filter((role) => !role.is_admin).length;
  const admins = data.roles.filter((role) => role.is_admin);
  return (
    <>
      {deletion.deleted !== null && (
        <p role="status" className="mt-3 flex items-center gap-2 text-label text-up">
          <Icon name="check" size={16} />
          {fill(t('roles.deleted'), { name: quoted(deletion.deleted) })}
        </p>
      )}
      <Group title={t('roles.mine')} label={t('roles.mine')} note={<span className="font-figure text-figure-small">{String(written)}</span>}>
        <Written data={data} deletion={deletion} />
      </Group>
      <Group title={t('roles.ready_group')} label={t('roles.ready_group')} note={t('roles.ready_note')}>
        {admins.map((role) => (
          <ReadyRow key={role.id} sharing={<AssistantPolicy data={data} role={role} />} name={roleLabel(role)} gives={t('roles.ready.admin')} holders={data.users.filter((user) => user.role_id === role.id)} />
        ))}
      </Group>
    </>
  );
}

function Header({ count }: { count: number | null }) {
  const full = count !== null && count >= MAX_ROLES;
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
      <p className="max-w-[78ch] text-control text-muted text-pretty">{t('roles.lede')}</p>
      {count !== null && (
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/settings/databases" className="inline-flex min-h-11 items-center text-control font-medium text-accent-text">
            {t('fieldNav.choose')}
          </Link>
          {full && (
            <span id="roles-full" className="text-label text-muted">
              {t('roles.full')}
            </span>
          )}
          {full ? (
            <Button className={CREATE_SIZE} disabled aria-describedby="roles-full">
              <Icon name="plus" />
              {t('roles.new')}
            </Button>
          ) : (
            <Link to="/settings/people/roles/new" className={`${buttonClass('primary')} ${CREATE_SIZE} no-underline`}>
              <Icon name="plus" />
              {t('roles.new')}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function Loading() {
  return (
    <div role="status" aria-busy="true" aria-label={t('roles.loading')} className="mt-4 overflow-hidden rounded-md border border-seam bg-panel">
      {['w-2/5', 'w-3/5', 'w-1/2', 'w-4/6', 'w-1/2', 'w-3/6'].map((width, row) => (
        <div key={row} className="border-b border-grid px-4 py-4 last:border-b-0">
          <SkeletonBar className={width} />
        </div>
      ))}
    </div>
  );
}

export function RolesPage() {
  const loaded = useRoleData();
  return (
    <div className="wrap-anywhere">
      <h2 className="sr-only">{t('admin.roles')}</h2>
      <Header count={loaded.status === 'ready' ? loaded.data.roles.length : null} />
      {loaded.status === 'loading' && <Loading />}
      {loaded.status === 'error' && <FailedBox title={t('roles.failed_title')} error={loaded.error} onRetry={loaded.retry} />}
      {loaded.status === 'ready' && <Lists data={loaded.data} />}
    </div>
  );
}
