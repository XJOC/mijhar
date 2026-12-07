import { EmptyState } from '../../components/EmptyState';
import { t } from '../../i18n';

export function DashboardPage() {
  return <EmptyState message={t('dashboard.placeholder')} />;
}
