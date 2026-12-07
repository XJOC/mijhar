import type { ChartType } from '../../api/types';
import { t } from '../../i18n';
import { CHART_TYPE_LABEL, CHART_TYPES } from './chartTypes';

// Each type drawn as a small picture of itself, on the 24px grid of the app's icons.
const TYPE_PATH: Record<ChartType, string> = {
  kpi: 'M3 9h10M3 14h6M15 16l3-5.5 3 5.5z',
  line: 'M3 17l5-6 4 3 8-8',
  bar: 'M6 20v-8M12 20V6M18 20v-5',
  area: 'M3 18l5-6 4 3 8-8v11H3z',
  pie: 'M12 3a9 9 0 1 0 9 9h-9zM15 3.5A9 9 0 0 1 20.5 9H15z',
  table: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M9 10v9',
};

function TypeIcon({ type }: { type: ChartType }) {
  return (
    <svg
      width={20}
      height={20}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {/* The area is the only shape with a fill: a light wash under its line. */}
      <path d={TYPE_PATH[type]} fill={type === 'area' ? 'currentColor' : 'none'} fillOpacity={0.18} />
    </svg>
  );
}

const TILE =
  'flex h-12.5 flex-col items-center justify-center gap-1 rounded-md border border-seam text-label text-muted transition-colors duration-150 ease-standard hover:border-seam-strong hover:text-ink aria-pressed:border-accent aria-pressed:bg-accent-wash aria-pressed:text-ink aria-pressed:shadow-[inset_0_0_0_1px_var(--color-accent)]';

/** The chart types as a 3 by 2 grid of drawn tiles; the picked one takes the accent wash and an inset ring. */
export function TypeTiles({ value, onChange }: { value: ChartType; onChange: (type: ChartType) => void }) {
  return (
    <div role="group" aria-label={t('widgets.chart_type')} className="grid grid-cols-3 gap-1.5">
      {CHART_TYPES.map((type) => (
        <button key={type} type="button" aria-pressed={value === type} onClick={() => onChange(type)} className={TILE}>
          <TypeIcon type={type} />
          {t(CHART_TYPE_LABEL[type])}
        </button>
      ))}
    </div>
  );
}
