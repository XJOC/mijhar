import type { Widget } from '../../../api/types';
import { t } from '../../../i18n';
import { isKpiLike } from '../cardKind';
import type { Session } from './session';

interface Props {
  widgets: readonly Widget[];
  session: Session;
  onMatch: (id: number) => void;
}

/** While a number is selected and the tab's numbers differ in width: one press gives them all its own. */
export function MatchWidths({ widgets, session, onMatch }: Props) {
  const numbers = new Set(widgets.filter((widget) => isKpiLike(widget.chart_type)).map((widget) => widget.id));
  const box = session.boxes.find(({ id }) => id === session.selected);
  if (box === undefined || !numbers.has(box.id) || session.boxes.every(({ id, width }) => !numbers.has(id) || width === box.width)) {
    return null;
  }
  return (
    <button type="button" className="min-h-control scroll-mt-[43dvh] scroll-mb-24 text-start text-label font-medium text-accent-text hover:underline" onClick={() => onMatch(box.id)}>
      {t('arrange.match')}
    </button>
  );
}
