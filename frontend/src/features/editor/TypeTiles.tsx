import { useMemo } from 'react';
import type { ChartType, QueryResult } from '../../api/types';
import { ChartTypeIcon } from '../../components/ChartTypeIcon';
import { Icon } from '../../components/icons';
import { joinList } from '../../i18n/list';
import { t } from '../../i18n';
import { CHART_TYPE_LABEL, CHART_TYPES } from './chartTypes';
import { fittingTypes } from './rareAxes';

// A tile grows a line taller when a translated name is wider than its cell, so no name is cut or spills.
const TILE =
  'relative flex min-h-12.5 min-w-0 flex-col items-center justify-center gap-1 rounded-md px-1 py-1.5 text-center text-balance border border-seam bg-panel text-label text-ink-2 transition-colors duration-150 ease-standard hover:border-seam-strong hover:text-ink aria-pressed:border-accent aria-pressed:bg-accent-wash aria-pressed:text-ink aria-pressed:shadow-[inset_0_0_0_1px_var(--color-accent)]';

interface Props {
  value: ChartType;
  result?: QueryResult | null;
  onChange: (type: ChartType) => void;
}

export function TypeTiles({ value, onChange, result = null }: Props) {
  const fits: ChartType[] = useMemo(() => fittingTypes(result), [result]);
  return (
    <div role="group" aria-label={t('widgets.chart_type')} className="grid grid-cols-3 gap-1.5">
      {CHART_TYPES.map((type) => (
        <button key={type} type="button" aria-pressed={value === type} onClick={() => onChange(type)} className={TILE}>
          {fits.includes(type) && (
            <>
              <Icon name="check" size={14} strokeWidth={2.4} className="absolute end-1 top-1 text-ink" />
              <span className="sr-only">{t('rare.fit')}</span>
            </>
          )}
          <ChartTypeIcon type={type} size={22} />
          {t(CHART_TYPE_LABEL[type])}
        </button>
      ))}
      {result && (
        <p aria-live="polite" className="col-span-3 text-label text-muted empty:hidden">
          {fits.length > 0 && [t('rare.fit'), joinList(fits.map((type) => t(CHART_TYPE_LABEL[type])))].join(' · ')}
        </p>
      )}
    </div>
  );
}
