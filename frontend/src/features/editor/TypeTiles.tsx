import type { ChartType } from '../../api/types';
import { ChartTypeIcon } from '../../components/ChartTypeIcon';
import { t } from '../../i18n';
import { CHART_TYPE_LABEL, CHART_TYPES } from './chartTypes';

// A tile grows a line taller when a translated name is wider than its cell, so no name is cut or spills.
const TILE =
  'flex min-h-12.5 min-w-0 flex-col items-center justify-center gap-1 rounded-md px-1 py-1.5 text-center text-balance border border-seam text-label text-muted transition-colors duration-150 ease-standard hover:border-seam-strong hover:text-ink aria-pressed:border-accent aria-pressed:bg-accent-wash aria-pressed:text-ink aria-pressed:shadow-[inset_0_0_0_1px_var(--color-accent)]';

/** The eleven chart types as a 3-column grid of drawn tiles; the picked one takes the accent wash and an inset ring. */
export function TypeTiles({ value, onChange }: { value: ChartType; onChange: (type: ChartType) => void }) {
  return (
    <div role="group" aria-label={t('widgets.chart_type')} className="grid grid-cols-3 gap-1.5">
      {CHART_TYPES.map((type) => (
        <button key={type} type="button" aria-pressed={value === type} onClick={() => onChange(type)} className={TILE}>
          <ChartTypeIcon type={type} size={20} />
          {t(CHART_TYPE_LABEL[type])}
        </button>
      ))}
    </div>
  );
}
