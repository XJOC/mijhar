import { Breadcrumbs } from '../../../components/Breadcrumbs';
import { t } from '../../../i18n';

/** The way back from a role's page: the people and permissions page, then its roles. */
export function RoleTrail({ name }: { name?: string }) {
  const roles = { label: t('admin.roles'), to: '/settings/people/roles' };
  return <Breadcrumbs items={[{ label: t('settings.group_people'), to: '/settings/people' }, roles, ...(name === undefined ? [] : [{ label: name }])]} />;
}
