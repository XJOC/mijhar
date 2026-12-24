import { useInRouterContext, useLocation } from 'react-router';

import type { DashboardFilter, QueryResult, VisualConfig, ChartType } from '../../api/types';
import { Checkbox } from '../../components/form';
import { t } from '../../i18n';
import { fill } from '../dashboards/drill';
import { useSubject, useSubjectText } from '../questions/words';
import { routePlace } from '../workspace/currentProject';
import { BoardLinkEditor } from './BoardLinkEditor';
import { shownAxes, usesBuilderSummary } from './previewInput';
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

export function ClickGroup(props: ClickGroupProps) {
  const card = useSubject() === 'card';
  const routed = useInRouterContext();
  if (!hasMarks(props.type) || usesBuilderSummary(props.visual)) return null;
  if (card && routed && props.access !== 'looks') return <CardClicks {...props} />;
  return <ClickSettings {...props} sourceId={null} />;
}

function CardClicks(props: ClickGroupProps) {
  const { pathname, search } = useLocation();
  const { dashboardId } = routePlace(pathname, search);
  return <ClickSettings {...props} sourceId={dashboardId} />;
}

function ClickSettings({ access, type, visual, onVisual, result, filters, hasRows, sourceId }: ClickGroupProps & { sourceId: number | null }) {
  const words = useSubjectText();
  const allowed = clickAllowed(visual);
  const disabled = access === 'looks';
  const column = shownAxes(result, type, visual).visual.x;
  const line = connectionLine(column, filters);
  const hint = disabled ? 'build.other_database' : sourceId === null ? 'editor.click_hint' : 'linkDraft.offHint';
  return (
    <section className="flex min-w-0 flex-col gap-2 border-b border-seam px-4 pt-2.5 pb-3 wrap-anywhere last:border-b-0">
      <h2 className="text-label font-medium text-ink-2">{t('editor.click_group')}</h2>
      <div className="[&>label]:min-h-11">
        <Checkbox label={words('editor.click_label')} checked={allowed} disabled={disabled} onChange={(on) => onVisual(withClick(visual, on))} />
      </div>
      <p className="text-control text-ink-2">{t(hint)}</p>
      {allowed && line !== null && (!disabled || line.key !== 'editor.click_no_filter') && (
        <p className="text-control text-ink-2">{fill(t(sourceId !== null && line.key === 'editor.click_no_filter' ? 'linkDraft.noLocal' : line.key), line.values)}</p>
      )}
      {allowed && hasRows && <p className="text-control text-ink-2">{t('editor.click_rows')}</p>}
      {allowed && sourceId !== null && (
        <BoardLinkEditor sourceId={sourceId} visual={visual} onVisual={onVisual} column={column}
          result={result} table={type === 'table'} filters={filters} />
      )}
    </section>
  );
}
