import { Field, inputClass } from '../../../components/form';
import { t } from '../../../i18n';
import { pathName } from '../../workspace/treeModel';
import { alertChoices, type DashboardPlace } from './cardIndex';
import { Group } from './GroupShell';
import type { DashboardView } from '../../../api/types';

interface CardGroupProps {
  dashboards: readonly DashboardPlace[];
  dashboardId: number | null;
  /** The chosen dashboard's cards, once it has loaded. */
  view: DashboardView | undefined;
  cardId: number | null;
  /** Fixed when the editor opened from a card or edits an alert: the card an alert watches does not change. */
  fixed: boolean;
  name: string;
  onDashboard: (id: number) => void;
  onCard: (id: number) => void;
  onName: (name: string) => void;
}

/** "البطاقة": the dashboard and the card, fixed when they are known, and the name the alert is written down under. */
export function CardGroup({ dashboards, dashboardId, view, cardId, fixed, name, onDashboard, onCard, onName }: CardGroupProps) {
  const { cards, notice } = alertChoices(view);
  // A refetch can remove the selection. Never let the browser silently pick the next option.
  const place = dashboards.find((item) => item.dashboard.id === dashboardId);
  const selected = cards.find((card) => card.id === cardId);
  const empty = dashboards.length === 0;
  return (
    <Group title={t('alert.group_card')}>
      <Field label={t('alert.dashboard')} hint={empty && !notice ? t('editorLock.noDashboard') : undefined}>
        {(props) => (
          <select {...props} value={place?.dashboard.id ?? ''} disabled={fixed || empty} onChange={(event) => onDashboard(Number(event.target.value))} className={inputClass}>
            {!place && <option value="">{t('alert.choose_dashboard')}</option>}
            {dashboards.map((place) => (
              <option key={place.dashboard.id} value={place.dashboard.id}>
                {pathName(place.path)} › {place.dashboard.title}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t('alert.card')} hint={notice && !fixed ? t(notice) : undefined}>
        {(props) => (
          <select {...props} value={selected?.id ?? ''} disabled={fixed || !place || cards.length === 0} onChange={(event) => onCard(Number(event.target.value))} className={inputClass}>
            {!selected && <option value="">{t('alert.choose_card')}</option>}
            {cards.map((card) => (
              <option key={card.id} value={card.id}>
                {card.title}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t('alert.name')} hint={t('alert.name_hint')}>
        {(props) => <input {...props} value={name} maxLength={120} autoComplete="off" onChange={(event) => onName(event.target.value)} className={inputClass} />}
      </Field>
    </Group>
  );
}
