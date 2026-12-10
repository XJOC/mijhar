import { useMemo } from 'react';
import { useSearchParams } from 'react-router';

import type { User } from '../../../api/types';
import { inputClass } from '../../../components/form';
import { QueryView } from '../../../components/QueryView';
import { Skeleton, SkeletonBar } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { useWorkspaceTree } from '../../workspace/useWorkspaceTree';
import { usePermissions, useRoles, useUsers } from '../adminQueries';
import { FailedBox } from '../roles/FailedBox';
import { indexFolders } from '../roles/folderIndex';
import { parseUserParam } from './permissionInput';
import { PersonView } from './PersonView';

function Loading() {
  return (
    <div role="status" aria-busy="true" aria-label={t('person.loading')} className="mt-5">
      <SkeletonBar className="h-9 w-80 max-w-full" />
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_288px] items-start gap-4 max-sheet:grid-cols-1">
        <div className="rounded-md border border-seam bg-panel p-4">
          <Skeleton lines={7} />
        </div>
        <div className="rounded-md border border-seam bg-panel p-4">
          <SkeletonBar className="w-3/5" />
        </div>
      </div>
    </div>
  );
}

/** One person's folders and databases. Everything is read side by side, and nothing partial is shown. */
function Person({ user }: { user: User }) {
  const permissions = usePermissions(user.id);
  // An admin's tree holds every folder and every database, off ones included.
  const tree = useWorkspaceTree();
  const roles = useRoles();
  const index = useMemo(() => (tree.data === undefined ? undefined : indexFolders(tree.data.projects)), [tree.data]);

  if (permissions.data !== undefined && tree.data !== undefined && roles.data !== undefined && index !== undefined) {
    return <PersonView data={{ user, permissions: permissions.data, index, databases: tree.data.databases, roles: roles.data }} />;
  }
  const failed = [permissions, tree, roles].filter((query) => query.isError);
  if (failed.length > 0) {
    return <FailedBox title={t('person.failed_title')} text={t('person.failed')} onRetry={() => failed.forEach((query) => void query.refetch())} />;
  }
  return <Loading />;
}

/** The picked person lives in the address, so a link can open one person's permissions directly. */
export function PermissionsPage() {
  const users = useUsers();
  const [params, setParams] = useSearchParams();
  const userId = parseUserParam(params.get('user'));

  return (
    <div className="max-w-290">
      <h1 className="text-headline font-semibold">{t('admin.permissions')}</h1>
      <p className="mt-0.5 max-w-[78ch] text-control text-muted text-pretty">{t('person.lede')}</p>
      <QueryView query={users} empty={{ when: (data) => data.length === 0, message: t('users.empty') }} loading={<Loading />}>
        {(data) => {
          const user = data.find((item) => item.id === userId);
          return (
            <>
              <label className="mt-3.5 flex max-w-105 flex-col gap-1 text-label text-muted max-phone:max-w-none">
                {t('person.pick')}
                <select value={user?.id ?? ''} onChange={(event) => setParams(event.target.value === '' ? {} : { user: event.target.value })} className={inputClass}>
                  <option value="">{t('person.choose')}</option>
                  {data.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name === '' ? item.email : `${item.name} (${item.email})`}
                    </option>
                  ))}
                </select>
              </label>
              {user === undefined ? (
                <div className="mt-4 flex flex-col gap-2 rounded-md border border-seam bg-panel px-5 py-7">
                  <h2 className="text-title font-semibold">{t('person.choose')}</h2>
                  <p className="max-w-[60ch] text-control text-ink-2 text-pretty">{t('person.choose_text')}</p>
                </div>
              ) : (
                <Person key={user.id} user={user} />
              )}
            </>
          );
        }}
      </QueryView>
    </div>
  );
}
