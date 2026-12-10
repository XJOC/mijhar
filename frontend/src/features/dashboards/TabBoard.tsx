import type { FilterValues, Layout, Widget } from '../../api/types';
import { cardOf, isTextCard } from './cardKind';
import { cardEditorPath } from './cardTools';
import { boardClass, boardPlaces } from './grid';
import { boardSegments } from './tabs';
import { HeadingCard, TextCard } from './TextCards';
import { WidgetCard } from './WidgetCard';

interface TabBoardProps {
  /** The cards of the open tab, or of the whole dashboard when it has no tabs. */
  widgets: readonly Widget[];
  layout: Layout;
  filters: FilterValues;
  /** Set when filters are applied; empty results then suggest clearing them. */
  onClearFilters: (() => void) | undefined;
  admin: boolean;
  /** The project a card reads, for admins; null where it is the dashboard's own. */
  databaseName: (databaseId: number | null) => string | null;
}

/**
 * The cards as boards, one per run of cards between headings. Only the cards
 * drawn here run, so a tab's queries start when the tab opens.
 */
export function TabBoard({ widgets, layout, filters, onClearFilters, admin, databaseName }: TabBoardProps) {
  const places = boardPlaces(widgets);
  return (
    <>
      {boardSegments(widgets).map((segment) =>
        segment.kind === 'heading' ? (
          <HeadingCard key={segment.widget.id} text={segment.widget.body ?? ''} />
        ) : (
          <div key={segment.widgets[0]?.id} className={boardClass(layout, { fitText: segment.widgets.some(isTextCard) })}>
            {segment.widgets.map((widget) => {
              const card = cardOf(widget);
              return card.kind === 'text' ? (
                <TextCard key={widget.id} widget={card.widget} layout={layout} editTo={admin ? cardEditorPath(widget) : undefined} place={places.get(widget.id)} />
              ) : (
                <WidgetCard
                  key={widget.id}
                  widget={card.widget}
                  layout={layout}
                  filters={filters}
                  actions={{ onClearFilters, editTo: admin ? cardEditorPath(widget) : undefined }}
                  // The project is an admin's concern; a viewer sees the card as part of the board.
                  databaseName={admin ? databaseName(widget.project_id) : null}
                  place={places.get(widget.id)}
                />
              );
            })}
          </div>
        ),
      )}
    </>
  );
}
