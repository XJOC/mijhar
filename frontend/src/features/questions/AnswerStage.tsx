import type { CSSProperties, ReactNode } from 'react';

import type { ChartType, Layout, VisualConfig } from '../../api/types';
import { isKpiLike, isLoneFigure } from '../dashboards/cardKind';

/** What the answer is by itself, whatever it is drawn as at the moment. */
interface Answer {
  chart_type: ChartType;
  visual_config: VisualConfig;
}

/** How the drawing sits in the stage: a table meets its edges, a lone figure or a message stands in the middle. */
function frameClass(answer: Answer, drawn: boolean, form: ChartType, numbers: number, last: boolean): string {
  if (!drawn) {
    // The editor's own messages know their place: in the middle, and on a phone at the top.
    return last ? 'p-4' : 'justify-center p-4 text-center [&_div]:justify-center';
  }
  if (form === 'table') {
    return '';
  }
  if (numbers > 0) {
    return 'px-(--cell-x)';
  }
  if (!isLoneFigure(answer) || !isKpiLike(form)) {
    // Names start under the title, and a drawing with its words on it runs to the stage's edges, as on a board.
    return 'px-(--cell-x) pt-5 pb-(--cell-b)';
  }
  // A huge figure keeps clear of the edges; a seamed stage's edges are the window's.
  const air = 'px-12 py-4 max-phone:px-4 [--figure-align:center]';
  return form === 'gauge' ? air : `${air} [&>*]:my-auto [&>*]:shrink-0`;
}

// The ring is as wide as the box is tall, so the group is held near that and its names sit beside it, not at the
// stage's far edge.
const PIE_GROUP = 'p-4 [container-type:size] [&>*]:mx-auto [&>*]:w-full [&>*]:max-w-[calc(100cqb+30rem)]';

// Phones scroll as one page, so the stage takes a height of its own there. A lone figure is one line: it stands on a
// band of colour, and what follows the answer stays in sight.
const HEIGHT = {
  band: 'phone:h-[clamp(20rem,46dvh,26rem)] phone:flex-none max-phone:min-h-64',
  figure: 'max-phone:min-h-64',
  trend: 'max-phone:min-h-[52dvh]',
  numbers: 'max-phone:h-[calc(var(--numbers)*8.5rem)] max-phone:flex-none',
  drawing: 'max-phone:h-[70dvh] max-phone:flex-none',
} as const;

interface AnswerStageProps {
  label: string;
  answer: Answer;
  /** How it is drawn now: the answer's own type, or one its reader switched to. */
  form: ChartType;
  /** A result is drawn, and not a message in its place. */
  drawn: boolean;
  /** The organization's card shape: seamed meets the edges of the page, spaced is a card inside them. */
  shape: Layout;
  /** How many numbers it shows together (`numbersShown`). */
  numbers?: number;
  /** Nothing follows the answer on its page, so a lone figure takes the room that is left too. */
  last?: boolean;
  /** What stands in the drawing's place for now, while the drawing stays mounted under it. */
  over?: ReactNode;
  className?: string;
  children: ReactNode;
}

const BODY = '@container flex min-h-0 flex-1 flex-col overflow-auto';

/** The box an answer is drawn in, on the question's page and on the builder's desk alike. */
export function AnswerStage({ label, answer, form, drawn, shape, numbers = 0, last = false, over = null, className = '', children }: AnswerStageProps) {
  // The brand's colour marks one number, with its trend or without, and nothing else.
  const figure = drawn && form === 'kpi' && numbers === 0;
  const several = drawn && numbers > 0;
  const height = several ? HEIGHT.numbers : !isKpiLike(form) ? HEIGHT.drawing : !isLoneFigure(answer) ? HEIGHT.trend : last ? HEIGHT.figure : HEIGHT.band;
  return (
    <section
      aria-label={label}
      data-shape={shape}
      data-figure={figure || undefined}
      style={several ? ({ '--numbers': numbers } as CSSProperties) : undefined}
      className={`answer-stage relative flex min-h-80 flex-1 flex-col overflow-hidden not-data-figure:bg-panel ${height} ${className}`}
    >
      {/* Out of the flow, so long rows scroll inside the stage instead of stretching it. */}
      <div className="absolute inset-0 flex flex-col">
        {over !== null && <div className={BODY}>{over}</div>}
        <div hidden={over !== null} className={`${BODY} ${drawn && form === 'pie' ? PIE_GROUP : frameClass(answer, drawn, form, numbers, last)}`}>
          {children}
        </div>
      </div>
    </section>
  );
}
