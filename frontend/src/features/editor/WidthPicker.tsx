import { t } from '../../i18n';
import { widthLabel } from '../../i18n/list';
import { COLUMNS, WIDTHS } from '../dashboards/units';

/** The size of the filled strip is the share of the board the card will occupy. */
export function WidthPicker({ value, onChange }: { value: number; onChange: (width: number) => void }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-label text-muted">
        {t('widgets.width')}
        {!WIDTHS.includes(value) && <span className="ms-2 text-ink">{widthLabel(value)}</span>}
      </legend>
      <div className="grid grid-cols-3 gap-1.5">
        {WIDTHS.map((width) => (
          <button
            key={width}
            type="button"
            aria-pressed={width === value}
            onClick={() => onChange(width)}
            className="flex min-h-13 scroll-mt-[40dvh] scroll-mb-24 flex-col items-center justify-center gap-1.5 rounded-md border border-seam-strong px-1 py-1.5 text-label text-ink-2 transition-colors hover:bg-panel-2 aria-pressed:border-accent aria-pressed:bg-accent/10 aria-pressed:text-accent-text"
          >
            <span aria-hidden="true" className="block h-1.5 w-10 overflow-hidden rounded-sm bg-seam-strong">
              <span className="block h-full rounded-sm bg-current" style={{ width: `${String((width / COLUMNS) * 100)}%` }} />
            </span>
            {widthLabel(width)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
