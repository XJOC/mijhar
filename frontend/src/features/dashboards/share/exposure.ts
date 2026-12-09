import type { DashboardView, WorkspaceDatabase } from '../../../api/types';
import { plural, t } from '../../../i18n';
import { joinList } from '../../../i18n/list';
import { databasesRead } from '../cardDatabase';
import { countScope, exportScope } from '../../export/scope';
import { cardsSummary } from '../../export/summary';
import { isQueryCard } from '../cardKind';
import { formatNumber } from '../charts/format';
import { orderWidgets } from '../grid';
import { hasTabs } from '../tabs';

/** What a public link opens to anyone who has it: the cards, and the databases they read. */
export interface Exposure {
  /** Cards that run a query: the ones that show data. */
  queries: number;
  /** Of those, tables, which show real rows (a customer's name, an amount) and not only totals. */
  tables: number;
  /** Tabs that hold a card; zero on a dashboard without tabs. */
  tabs: number;
  hasTabs: boolean;
  /** The databases the query cards read, each once, in the order the board reaches them. */
  sources: string[];
  /** Databases a query card reads whose name is not known, so the sentence still counts them. */
  unnamed: number;
}

export function exposure(dashboard: Pick<DashboardView, 'tabs' | 'widgets'>, databases: readonly Pick<WorkspaceDatabase, 'id' | 'name'>[]): Exposure {
  const cards = orderWidgets(dashboard.widgets).filter(isQueryCard);
  const count = countScope(exportScope(dashboard, null));
  const ids = databasesRead(cards);
  const named = ids.flatMap((id) => databases.find((database) => database.id === id)?.name ?? []);
  return {
    queries: count.queries,
    tables: cards.filter((card) => card.chart_type === 'table').length,
    tabs: count.tabs,
    hasTabs: hasTabs(dashboard.tabs),
    sources: named,
    unnamed: ids.length - named.length,
  };
}

export interface ExposureLines {
  sees: string;
  /** Null when no card is a table. */
  tables: string | null;
  sources: string;
}

/** The three sentences of the warning, which name what opens (docs/design/share.md, "The warning"). */
export function exposureLines(found: Exposure): ExposureLines {
  const cards = cardsSummary({ queries: found.queries, tabs: found.tabs }, null, found.hasTabs);
  const total = found.sources.length + found.unnamed;
  // Names are given only when every source has one, or the sentence would list fewer than it counts.
  const names = found.unnamed === 0 ? joinList(found.sources) : '';
  const sources = plural(found.unnamed === 0 ? 'share.sources_named' : 'share.sources_counted', total, formatNumber(total)).replace('{names}', names);
  return {
    sees: t('share.warn_sees').replace('{cards}', cards),
    tables: found.tables === 0 ? null : plural('share.tables', found.tables, formatNumber(found.tables)),
    sources,
  };
}
