import { Breadcrumbs, type Crumb } from '../../../components/Breadcrumbs';
import { t } from '../../../i18n';
import { useWorkspaceTree } from '../useWorkspaceTree';

/** The trail above a table: "قواعد البيانات", then this database. */
export function DataCrumbs({ projectId }: { projectId: number }) {
  const tree = useWorkspaceTree();
  const database = tree.data?.databases.find((item) => item.id === projectId);
  const crumbs: Crumb[] = [{ label: t('nav.data'), to: '/data' }];
  if (database !== undefined) {
    crumbs.push({ label: database.name, to: `/data/${String(database.id)}` });
  }
  return <Breadcrumbs items={crumbs} />;
}
