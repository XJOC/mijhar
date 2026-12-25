import { Field, inputClass } from '../../../components/form';
import { t, type MessageKey } from '../../../i18n';
import { pathName } from '../../workspace/treeModel';
import { alertChoices, takesNoAlert, type DashboardPlace } from './cardIndex';
import { Group, Stated } from './GroupShell';
import type { DashboardView } from '../../../api/types';

interface CardGroupProps {
  dashboards: readonly DashboardPlace[];
  /** Every dashboard read, with those that take no alert and so are not in `dashboards`. */
  views: ReadonlyMap<number, DashboardView>;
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
export function CardGroup({ dashboards, views, dashboardId, view, cardId, fixed, name, onDashboard, onCard, onName }: CardGroupProps) {
  const { cards, notice } = alertChoices(view);
  // A refetch can remove the selection. Never let the browser silently pick the next option.
  const place = dashboards.find((item) => item.dashboard.id === dashboardId);
  const selected = cards.find((card) => card.id === cardId);
  const empty = dashboards.length === 0;
  const hints: MessageKey[] = [];
  if (empty && !notice) hints.push('editorLock.noDashboard');
  if (!fixed && [...views.values()].some(takesNoAlert)) hints.push('editorLock.leftOut');
  const cardHint = place && !view ? 'alert.board_unread' : notice;
  // Once known, what cannot change is said: a control that does nothing asks to be pressed.
  const known = fixed && place !== undefined && selected !== undefined;
  const pickers = (
    <>
      <Field label={t('alert.dashboard')} hint={hints.length > 0 ? hints.map((key) => t(key)).join(' ') : undefined}>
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
      <Field label={t('alert.card')} hint={cardHint && !fixed ? t(cardHint) : undefined}>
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
    </>
  );
  return (
    <Group title={t('alert.group_card')}>
      {known ? (
        <>
          <Stated label={t('alert.dashboard')}>{`${pathName(place.path)} › ${place.dashboard.title}`}</Stated>
          <Stated label={t('alert.card')}>{selected.title}</Stated>
        </>
      ) : (
        pickers
      )}
      <Field label={t('alert.name')} hint={t('alert.name_hint')}>
        {(props) => <input {...props} value={name} maxLength={120} autoComplete="off" onChange={(event) => onName(event.target.value)} className={inputClass} />}
      </Field>
    </Group>
  );
}
