/*
 * The open tab as the board has it, drawn small and without its data: every card in its place, each leading to where
 * it is changed (DESIGN.md, Board edit page).
 */
import type { ReactNode } from 'react';

import type { Layout, Widget } from '../../api/types';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { leadCard } from '../dashboards/cardKind';
import { boardPlaces } from '../dashboards/grid';
import { boardSegments } from '../dashboards/tabs';
import { CardName, PlanTile } from './PlanTile';

// The board's columns, at less than half its height, and one card to a row on a phone, where its tools need the room.
// A row grows with a name or a note that needs another line.
const PLAN = 'grid grid-cols-24 auto-rows-[minmax(80px,auto)] @container/board max-phone:grid-cols-1 max-phone:auto-rows-auto';
const SHAPE: Record<Layout, string> = {
  spaced: 'gap-3 max-phone:gap-2.5',
  seamed: 'gap-px overflow-hidden rounded-md border border-seam bg-panel',
};

interface BoardPlanProps {
  /** The open tab's cards, in the board's order. */
  widgets: readonly Widget[];
  foreign: (widget: Widget) => boolean;
  tools: (widget: Widget) => ReactNode;
}

/** A heading closes the cards above it, as it does on the board. */
function PlanHeading({ widget, tools }: { widget: Widget; tools: ReactNode }) {
  return (
    <div className="relative mt-3 flex min-h-control items-center gap-2 rounded-sm has-[a:hover]:bg-nav-hover first:mt-0">
      <CardName widget={widget} className="flex-1 truncate py-1 text-title" />
      {tools}
    </div>
  );
}

export function BoardPlan({ widgets, foreign, tools }: BoardPlanProps) {
  const layout = useBoardLayout();
  const places = boardPlaces(widgets);
  const lead = leadCard(widgets);
  return (
    <div className="flex flex-col gap-3">
      {boardSegments(widgets).map((segment) =>
        segment.kind === 'heading' ? (
          <PlanHeading key={segment.widget.id} widget={segment.widget} tools={tools(segment.widget)} />
        ) : (
          <ol key={segment.widgets[0]?.id} className={`${PLAN} ${SHAPE[layout]}`}>
            {segment.widgets.map((widget) => (
              <PlanTile
                key={widget.id}
                widget={widget}
                layout={layout}
                place={places.get(widget.id)}
                lead={widget.id === lead}
                foreign={foreign(widget)}
                tools={tools(widget)}
              />
            ))}
          </ol>
        ),
      )}
    </div>
  );
}
