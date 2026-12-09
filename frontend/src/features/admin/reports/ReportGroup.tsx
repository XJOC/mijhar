import { Field, inputClass } from '../../../components/form';
import { t } from '../../../i18n';
import { pathName } from '../../workspace/treeModel';
import type { DashboardPlace } from '../alerts/cardIndex';
import { Group } from '../alerts/GroupShell';

const MAX_NAME = 120;

interface ReportGroupProps {
  places: readonly DashboardPlace[];
  dashboardId: number | null;
  fixed: boolean;
  name: string;
  onDashboard: (id: number) => void;
  onName: (name: string) => void;
}

function pathOf({ path, dashboard }: DashboardPlace): string {
  return `${pathName(path)} › ${dashboard.title}`;
}

/** "التقرير": the dashboard it sends and the name its subject starts with. */
export function ReportGroup({ places, dashboardId, fixed, name, onDashboard, onName }: ReportGroupProps) {
  const current = places.find((place) => place.dashboard.id === dashboardId);
  return (
    <Group title={t('report.group_report')}>
      {fixed ? (
        <div className="flex flex-col gap-1">
          <span className="text-label font-medium text-ink-2">{t('alert.dashboard')}</span>
          <span className="text-control">{current === undefined ? t('state.loading') : pathOf(current)}</span>
        </div>
      ) : (
        <Field label={t('alert.dashboard')}>
          {(props) => (
            <select {...props} value={dashboardId ?? ''} onChange={(event) => onDashboard(Number(event.target.value))} className={inputClass}>
              <option value="" disabled>
                {t('alert.choose_dashboard')}
              </option>
              {places.map((place) => (
                <option key={place.dashboard.id} value={place.dashboard.id}>
                  {pathOf(place)}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      <Field label={t('alert.name')} hint={t('report.name_hint')}>
        {(props) => <input {...props} value={name} maxLength={MAX_NAME} onChange={(event) => onName(event.target.value)} className={inputClass} />}
      </Field>
    </Group>
  );
}
