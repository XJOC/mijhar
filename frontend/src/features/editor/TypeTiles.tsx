import { useMemo } from 'react';
import type { ChartType, QueryResult } from '../../api/types';
import { ChartTypeIcon } from '../../components/ChartTypeIcon';
import { joinList } from '../../i18n/list';
import { t } from '../../i18n';
import { fill } from '../dashboards/drill';
import { CHART_TYPE_LABEL, CHART_TYPES } from './chartTypes';
import { fittingTypes } from './rareAxes';

// A tile grows a line taller when a translated name is wider than its cell, so no name is cut or spills.
const TILE =
  'flex min-h-15 min-w-0 flex-col items-center justify-center gap-1 rounded-sm px-1 py-1.5 text-center text-label text-balance text-ink-2 transition-colors duration-150 ease-standard hover:bg-nav-hover hover:text-ink aria-pressed:bg-nav-on aria-pressed:font-semibold aria-pressed:text-ink';

interface Props {
  value: ChartType;
  result?: QueryResult | null;
  onChange: (type: ChartType) => void;
}

export function TypeTiles({ value, onChange, result = null }: Props) {
  const fitting: ChartType[] = useMemo(() => fittingTypes(result), [result]);
  // Said in words and never on the tiles: a mark on one tile beside the chosen one reads as two choices.
  const others = fitting.filter((type) => type !== value);
  return (
    <div role="group" aria-label={t('widgets.chart_type')} className="grid grid-cols-3 gap-1">
      {CHART_TYPES.map((type) => (
        <button key={type} type="button" aria-pressed={value === type} onClick={() => onChange(type)} className={TILE}>
          <ChartTypeIcon type={type} size={22} />
          {t(CHART_TYPE_LABEL[type])}
        </button>
      ))}
      {result && (
        <p aria-live="polite" className="col-span-3 text-label text-muted empty:hidden">
          {others.length > 0 && fill(t('rare.fit'), { types: joinList(others.map((type) => t(CHART_TYPE_LABEL[type]))) })}
        </p>
      )}
    </div>
  );
}
