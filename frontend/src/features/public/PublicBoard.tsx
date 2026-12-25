import type { Layout, PublicWidget } from '../../api/types';
import { cardOf, leadCard } from '../dashboards/cardKind';
import { aloneOnPhone, boardClass, boardPlaces, growsOnPhone } from '../dashboards/grid';
import { boardSegments } from '../dashboards/tabs';
import { HeadingCard, TextCard } from '../dashboards/TextCards';
import { PublicCard } from './PublicCard';

interface PublicBoardProps {
  token: string;
  /** The open tab's cards in board order, or every card on a dashboard without tabs. */
  widgets: readonly PublicWidget[];
  layout: Layout;
}

/** The board as the dashboard draws it, one grid per run of cards between headings; only these cards run. */
export function PublicBoard({ token, widgets, layout }: PublicBoardProps) {
  const places = boardPlaces(widgets);
  const lead = leadCard(widgets);
  const alone = aloneOnPhone(widgets);
  return (
    <>
      {boardSegments(widgets).map((segment) =>
        segment.kind === 'heading' ? (
          <HeadingCard key={segment.widget.id} text={segment.widget.body ?? ''} />
        ) : (
          <div key={segment.widgets[0]?.id} className={boardClass(layout, { fit: segment.widgets.some(growsOnPhone) })}>
            {segment.widgets.map((widget) => {
              const card = cardOf(widget);
              return card.kind === 'text' ? (
                <TextCard key={widget.id} widget={card.widget} layout={layout} editTo={undefined} place={places.get(widget.id)} />
              ) : (
                <PublicCard key={widget.id} token={token} widget={card.widget} layout={layout} place={places.get(widget.id)} lead={widget.id === lead} alone={alone.has(widget.id)} />
              );
            })}
          </div>
        ),
      )}
    </>
  );
}
