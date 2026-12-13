import type { DashboardFilter, QueryResult, VisualConfig, ChartType } from '../../api/types';
import { Checkbox } from '../../components/form';
import { t } from '../../i18n';
import { fill } from '../dashboards/drill';
import { useSubjectText } from '../questions/words';
import { shownAxes } from './previewInput';
import { clickAllowed, connectionLine, hasMarks, withClick } from './rowsSource';
import type { CardAccess } from './useBuilderCard';

interface ClickGroupProps {
  access: CardAccess;
  type: ChartType;
  visual: VisualConfig;
  onVisual: (visual: VisualConfig) => void;
  /** The last successful preview, which picks the category column when the card leaves it automatic. */
  result: QueryResult | null;
  filters: readonly DashboardFilter[];
  /** The card has a rows query, so a click opens the rows. */
  hasRows: boolean;
}

/**
 * Under the axes: the switch that turns clicking off for this card, and one
 * sentence on what a click on the category column does (DESIGN.md, card
 * editor). The SQL name may be written here: this screen is the editor's.
 */
export function ClickGroup({ access, type, visual, onVisual, result, filters, hasRows }: ClickGroupProps) {
  const words = useSubjectText();
  if (!hasMarks(type)) {
    return null;
  }
  const allowed = clickAllowed(visual);
  const disabled = access === 'looks';
  const line = connectionLine(shownAxes(result, type, visual).visual.x, filters);
  return (
    <section className="flex flex-col gap-2 border-b border-seam px-4 pt-2.5 pb-3 last:border-b-0">
      <h2 className="text-label font-medium text-ink-2">{t('editor.click_group')}</h2>
      <Checkbox label={words('editor.click_label')} checked={allowed} disabled={disabled} onChange={(on) => onVisual(withClick(visual, on))} />
      <p className="text-label-small text-muted">{t(disabled ? 'build.other_database' : 'editor.click_hint')}</p>
      {allowed && line !== null && (!disabled || line.key !== 'editor.click_no_filter') && (
        <p className="text-label-small text-ink-2">{fill(t(line.key), line.values)}</p>
      )}
      {allowed && hasRows && <p className="text-label-small text-ink-2">{t('editor.click_rows')}</p>}
    </section>
  );
}
