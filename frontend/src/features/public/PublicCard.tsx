import { useMemo } from 'react';

import type { Layout, PublicWidget } from '../../api/types';
import type { Cell } from '../dashboards/arrange/placement';
import type { CardActions } from '../dashboards/CardStates';
import type { CardInfo } from '../dashboards/drillContext';
import { headerPeriod } from '../dashboards/headerPeriod';
import { CardCell } from '../dashboards/WidgetCard';
import { CardHeader } from '../dashboards/WidgetHeader';
import { publicErrorMessage } from './publicErrors';
import { usePublicRun } from './usePublicRun';

// A public card draws the board's own cell with nothing to act on: no tools, no download, and marks that do nothing.
const PUBLIC_ACTIONS: CardActions = { describeError: publicErrorMessage };

interface PublicCardProps {
  token: string;
  /** A card that runs a query; the board has already told it from a text card. */
  widget: PublicWidget & { chart_type: Exclude<PublicWidget['chart_type'], 'text' | 'heading'> };
  layout: Layout;
  /** The card's saved cell on an arranged tab. */
  place?: Cell | undefined;
  /** The number that leads the board, on the brand's colour. */
  lead: boolean;
  /** Nothing stands beside it on a phone, so it takes the row. */
  alone?: boolean;
}

export function PublicCard({ token, widget, layout, place, lead, alone }: PublicCardProps) {
  const run = usePublicRun(token, widget.id);
  // `off` turns every mark into plain drawing: no filter, no rows menu, no pointer.
  const info = useMemo<CardInfo>(() => ({ id: widget.id, title: widget.title, rows: false, off: true }), [widget.id, widget.title]);
  const period = useMemo(() => headerPeriod(widget.chart_type, widget.visual_config, run.data), [widget.chart_type, widget.visual_config, run.data]);
  return (
    <CardCell
      widget={widget}
      layout={layout}
      run={run}
      actions={PUBLIC_ACTIONS}
      info={info}
      place={place}
      lead={lead}
      alone={alone}
      header={(headingId, compact) => (
        <CardHeader
          title={widget.title}
          headingId={headingId}
          truncated={run.data?.truncated === true}
          compact={compact}
          lead={lead}
          tools={[]}
          period={period}
        />
      )}
    />
  );
}
