import { Breadcrumbs, type Crumb } from '../../../components/Breadcrumbs';
import { t } from '../../../i18n';
import { useWorkspaceTree } from '../useWorkspaceTree';

/** The trail above a table: "البيانات", then this database. */
export function DataCrumbs({ projectId }: { projectId: number }) {
  const tree = useWorkspaceTree();
  const project = tree.data?.projects.find((item) => item.id === projectId);
  const crumbs: Crumb[] = [{ label: t('nav.data') }];
  if (project !== undefined) {
    crumbs.push({ label: project.name, to: `/data/${String(project.id)}` });
  }
  return <Breadcrumbs items={crumbs} />;
}
