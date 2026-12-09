import { Breadcrumbs, type Crumb } from '../../../components/Breadcrumbs';
import { t } from '../../../i18n';
import { browsableProjects } from '../sections';
import { useWorkspaceTree } from '../useWorkspaceTree';

/** The trail above a table: the databases (when there is more than one), then this database. */
export function DataCrumbs({ projectId }: { projectId: number }) {
  const tree = useWorkspaceTree();
  const project = tree.data?.projects.find((item) => item.id === projectId);
  const crumbs: Crumb[] = [];
  if (browsableProjects(tree.data).length > 1) {
    crumbs.push({ label: t('nav.data'), to: '/data' });
  }
  if (project !== undefined) {
    crumbs.push({ label: project.name, to: `/data/${String(project.id)}` });
  }
  return <Breadcrumbs items={crumbs} />;
}
