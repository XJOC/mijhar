import type { ChartType } from '../../../api/types';
import { Icon, type IconName } from '../../../components/icons';
import { t, type MessageKey } from '../../../i18n';
import type { QueryWidget } from '../../dashboards/cardKind';
import { Group, Hint } from '../alerts/GroupShell';

// What the email keeps of each card (PROJECT_PLAN.md, 2.25: the server reads this much and no more).
const NUMBER = { icon: 'kpi', shows: 'report.shows.number' } as const;
const SERIES = { icon: 'line', shows: 'report.shows.series' } as const;
const TOP = { icon: 'bars', shows: 'report.shows.top' } as const;

const TABLE = { icon: 'table', shows: 'report.shows.table' } as const;

const IN_EMAIL: Record<ChartType, { icon: IconName; shows: MessageKey }> = {
  kpi: NUMBER,
  progress: NUMBER,
  gauge: NUMBER,
  line: SERIES,
  area: SERIES,
  combo: SERIES,
  bar: TOP,
  hbar: TOP,
  pie: TOP,
  funnel: TOP,
  table: TABLE,
  pivot: TABLE,
  waterfall: TABLE,
  sankey: TABLE,
  map: TABLE,
};

interface CardsGroupProps {
  cards: readonly QueryWidget[];
  hidden: readonly number[];
  onChange: (hidden: number[]) => void;
}

/** "البطاقات": the dashboard's cards with how each appears in the email; an unchecked one is left out. */
export function CardsGroup({ cards, hidden, onChange }: CardsGroupProps) {
  const chosen = cards.filter((card) => !hidden.includes(card.id)).length;
  return (
    <Group title={t('report.cards')} count={chosen}>
      <ul>
        {cards.map((card) => (
          <li key={card.id} className="border-b border-grid last:border-b-0">
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 py-1.5">
              <input
                type="checkbox"
                checked={!hidden.includes(card.id)}
                onChange={(event) => onChange(event.target.checked ? hidden.filter((id) => id !== card.id) : [...hidden, card.id])}
                className="size-4 shrink-0 accent-accent"
              />
              <Icon name={IN_EMAIL[card.chart_type].icon} size={16} className="shrink-0 text-muted" />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-control">{card.title}</span>
                <span className="text-label-small text-muted">{t(IN_EMAIL[card.chart_type].shows)}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <Hint>{t('report.hint_cards')}</Hint>
    </Group>
  );
}
