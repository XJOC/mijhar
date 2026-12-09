import type { DashboardFilter, FilterValues, Tab } from '../../api/types';
import { plural, t } from '../../i18n';
import { joinList } from '../../i18n/list';
import { formatNumber } from '../dashboards/charts/format';
import { appliedFilterPairs } from './filterText';
import type { ScopeCount } from './scope';

/** "12 بطاقة استعلام في 3 تبويبات", or "7 بطاقات استعلام في «نظرة عامة»", or just the cards on a dashboard without tabs. */
export function cardsSummary(count: ScopeCount, tab: Pick<Tab, 'name'> | null, hasTabs: boolean): string {
  const cards = plural('export.cards', count.queries, formatNumber(count.queries));
  if (!hasTabs) {
    return cards;
  }
  if (tab !== null) {
    return t('export.cards_in_tab').replace('{cards}', cards).replace('{tab}', tab.name);
  }
  return t('export.cards_in_tabs').replace('{cards}', cards).replace('{tabs}', plural('export.tabs', count.tabs, formatNumber(count.tabs)));
}

/** The applied filters as one line, each pair as "name value"; a line saying so when none is applied. */
export function filtersSummary(filters: readonly DashboardFilter[], applied: FilterValues): string {
  const pairs = appliedFilterPairs(filters, applied, joinList);
  return pairs.length === 0 ? t('export.no_filters') : pairs.map((pair) => `${pair.label} ${pair.value}`).join(' · ');
}
