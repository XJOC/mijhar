import type { LogFacets } from '../../../api/queryLog';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { DatabaseFilter, UserFilter } from './SingleFilter';
import { SourceFilter, StatusFilter } from './MultiFilter';
import { hasFilters, PERIODS, type LogView } from './logView';
import type { LogViewControls } from './useLogView';

interface FilterBarProps {
  controls: LogViewControls;
  facets: LogFacets | undefined;
  /** Runs under every filter. */
  total: number | null;
  /** The title of the one group the log is narrowed to. */
  cardTitle: string;
  onMenu: (open: boolean) => void;
}

function PeriodControl({ period, onChange }: { period: LogView['period']; onChange: (period: LogView['period']) => void }) {
  return (
    <div role="group" aria-label={t('querylog.period_label')} className="inline-flex gap-0.5 rounded-md border border-seam bg-panel p-0.75 max-phone:col-span-full">
      {PERIODS.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={period === option}
          onClick={() => onChange(option)}
          className="h-option rounded-sm px-2.75 text-label whitespace-nowrap text-muted transition-colors duration-150 ease-standard hover:text-ink aria-pressed:bg-panel-2 aria-pressed:font-medium aria-pressed:text-ink aria-pressed:shadow-[inset_0_0_0_1px_var(--color-seam-strong)] max-phone:flex-1 max-phone:px-1"
        >
          {t(`querylog.period.${option}`)}
        </button>
      ))}
    </div>
  );
}

/** The period first, then the four filters, then the one-group chip the inspector sets. */
export function FilterBar({ controls, facets, total, cardTitle, onMenu }: FilterBarProps) {
  const { view, filter, clear } = controls;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-seam px-6 pb-3.5 max-phone:grid max-phone:grid-cols-2 max-phone:gap-1.5 max-phone:px-3.5 max-phone:pb-3">
      <PeriodControl period={view.period} onChange={(period) => filter({ period })} />
      <StatusFilter facets={facets} picked={view.status} onChange={(status) => filter({ status })} onMenu={onMenu} />
      <SourceFilter facets={facets} picked={view.source} onChange={(source) => filter({ source })} onMenu={onMenu} />
      <UserFilter facets={facets} total={total} picked={view.user} onChange={(user) => filter({ user })} onMenu={onMenu} />
      <DatabaseFilter facets={facets} picked={view.project} onChange={(project) => filter({ project })} onMenu={onMenu} />
      {view.card !== null && (
        <button
          type="button"
          title={t('querylog.remove_card')}
          aria-label={`${t('querylog.remove_card')}: ${cardTitle}`}
          onClick={() => filter({ card: null })}
          className="inline-flex h-field min-w-0 items-center gap-1.5 rounded-md border border-seam-strong bg-panel ps-2.75 pe-2.25 text-control font-medium max-phone:col-span-full max-phone:justify-between"
        >
          <span className="font-normal text-muted">{t('querylog.filter.card')}</span>
          <span className="max-w-60 truncate">{cardTitle}</span>
          <Icon name="close" size={16} className="text-muted" />
        </button>
      )}
      {hasFilters(view) && (
        <button type="button" onClick={clear} className="h-option rounded-sm px-2 text-label font-medium text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink max-phone:col-span-full">
          {t('querylog.clear')}
        </button>
      )}
    </div>
  );
}
