import type { Widget } from '../../api/types';
import { ChartTypeIcon } from '../../components/ChartTypeIcon';
import { Icon } from '../../components/icons';
import { cardOf } from './cardKind';

interface CardSignProps {
  widget: Pick<Widget, 'chart_type'>;
  size?: number;
  className?: string;
}

/** The sign of what a card is, where its data is not drawn: its chart's own, or a text's or a heading's. */
export function CardSign({ widget, size, className }: CardSignProps) {
  const card = cardOf(widget);
  return card.kind === 'query' ? (
    <ChartTypeIcon type={card.widget.chart_type} size={size} className={className} />
  ) : (
    <Icon name={card.widget.chart_type} size={size} className={className} />
  );
}
