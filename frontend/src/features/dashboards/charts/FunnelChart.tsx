import type { CSSProperties } from 'react';

import type { QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { MarkButton, markRowClass } from '../MarkButton';
import { moveMarkFocus } from '../drill';
import { useMarks, type Marks } from '../drillContext';
import { resolveAxes } from './axes';
import { ChartProblemView } from './ChartProblemView';
import { formatNumber, formatShare } from './format';
import { computeFunnel, type Funnel, type FunnelStep } from './funnel';
import { Figure, Triangle } from './kpiParts';
import { funnelText } from './readerText';
import { useOverflowing } from './useFit';
import { useSize } from './useSize';

interface FunnelChartProps {
  result: QueryResult;
  visual: VisualConfig;
  /** The card's height in board rows: one row and 480px give the steps side by side. */
  rows: number;
}

const ACROSS_WIDTH = 480;

type Layout = 'rows' | 'dense' | 'across';

// On the answer stage the steps share the height (`--rows` of them), as a bar list's rows do.
const STAGE_TEXT = 'in-[.answer-stage]:text-[length:clamp(var(--text-figure),min(18cqb/var(--rows),4cqi),20px)]';
const STAGE_NAME = 'in-[.answer-stage]:text-[length:clamp(var(--text-control),min(18cqb/var(--rows),4cqi),20px)]';

interface StepProps {
  step: FunnelStep;
  index: number;
  funnel: Funnel;
  layout: Layout;
  marks: Marks;
}

/** The step's count as the card writes it, for the sentence a screen reader gets. */
function figureOf(step: FunnelStep): string | null {
  return step.value === null ? null : formatNumber(step.value);
}

/** The step's full-width track in `grid`, with its accent fill: the empty rest is what was lost since the first step. */
function Track({ share }: { share: number }) {
  return (
    <div aria-hidden="true" className="relative h-2.5 rounded-e-[3px] bg-grid in-[.answer-stage]:h-[clamp(10px,28cqb/var(--rows),48px)]">
      <div className="absolute inset-y-0 start-0 rounded-e-[3px] bg-series-1" style={{ width: `${(Math.min(share, 1) * 100).toFixed(1)}%` }} />
    </div>
  );
}

function Count({ step, funnel, className = '' }: { step: FunnelStep; funnel: Funnel; className?: string }) {
  return (
    <span dir="ltr" className={`font-figure text-figure whitespace-nowrap text-ink-2 ${STAGE_TEXT} ${className}`}>
      <Figure cell={step.cell} money={funnel.money} />
    </span>
  );
}

function ConversionText({ step, worst }: { step: FunnelStep; worst: boolean }) {
  return (
    <span dir="ltr" className={`inline-flex items-center gap-0.75 font-figure text-figure-small ${worst ? 'text-down' : 'text-muted'}`}>
      {worst && <Triangle up={false} />}
      {step.conversion === null ? '–' : formatShare(step.conversion)}
    </span>
  );
}

/** Between two steps: the conversion from the one before; the lowest one in the funnel is coral and says so. */
function Between({ step, worst }: { step: FunnelStep; worst: boolean }) {
  return (
    <li className={`flex items-center gap-1.5 py-0.75 text-label-small ${STAGE_TEXT} ${worst ? 'text-down' : 'text-muted'}`}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 5v14M6 13l6 6 6-6" />
      </svg>
      {worst && <Triangle up={false} />}
      <span>
        <span dir="ltr" className={`font-figure ${worst ? '' : 'text-ink-2'}`}>
          {step.conversion === null ? '–' : formatShare(step.conversion)}
        </span>{' '}
        {t(worst ? 'funnel.from_previous_worst' : 'funnel.from_previous')}
      </span>
    </li>
  );
}

function RowStep({ step, index, funnel, layout, marks }: StepProps) {
  const dense = layout === 'dense';
  const worst = funnel.worst === index;
  return (
    <>
      {index > 0 && !dense && <Between step={step} worst={worst} />}
      <li className={`flex flex-col ${markRowClass(marks, index)} ${dense ? 'mt-3 gap-0.5 first-of-type:mt-0' : 'gap-1'}`}>
        <MarkButton marks={marks} index={index} name={step.name} figure={figureOf(step)} />
        <div className={`flex items-baseline gap-2.5 text-control ${STAGE_NAME}`}>
          <span className="min-w-0 flex-1 truncate" title={step.name}>
            {step.name}
          </span>
          {dense && index > 0 && <span className="flex min-w-15.5 justify-end"><ConversionText step={step} worst={worst} /></span>}
          <Count step={step} funnel={funnel} className={dense ? 'min-w-14 text-end @max-[320px]:hidden' : ''} />
          <span dir="ltr" className={`min-w-13.5 text-end font-figure text-figure font-medium ${STAGE_TEXT}`}>
            {formatShare(step.share)}
          </span>
        </div>
        <Track share={step.share} />
      </li>
    </>
  );
}

/** The dense layout's one-line header naming its three figure columns. */
function DenseHead() {
  return (
    <li aria-hidden="true" className="mb-1 flex gap-2.5 text-label-small text-muted">
      <span className="flex-1" />
      <span className="min-w-15.5 text-end">{t('funnel.from_previous')}</span>
      <span className="min-w-14 text-end @max-[320px]:hidden">{t('funnel.count')}</span>
      <span className="min-w-13.5 text-end">{t('funnel.from_first')}</span>
    </li>
  );
}

function AcrossStep({ step, index, funnel, marks }: Omit<StepProps, 'layout'>) {
  const worst = funnel.worst === index;
  return (
    <li className={`${markRowClass(marks, index)} flex min-w-0 flex-1 flex-col justify-end gap-1 border-s border-seam px-2.5 first:border-s-0 first:ps-0`}>
      <MarkButton marks={marks} index={index} name={step.name} figure={figureOf(step)} />
      <span className={`flex min-h-5 items-center gap-1 text-label-small ${worst ? 'text-down' : 'text-muted'}`}>
        {index > 0 && (
          <>
            {worst ? <Triangle up={false} /> : <Chevron />}
            <ConversionText step={step} worst={false} />
            {/* The words join the percentage from 760px; before that the figure alone stands for it. */}
            <span className="hidden whitespace-nowrap @min-[760px]:inline">{t('funnel.from_previous')}</span>
          </>
        )}
      </span>
      <span className="truncate text-control" title={step.name}>
        {step.name}
      </span>
      <Count step={step} funnel={funnel} className="self-start" />
      <Track share={step.share} />
      <span dir="ltr" className="self-start font-figure text-figure font-medium">
        {formatShare(step.share)}
      </span>
    </li>
  );
}

function Chevron() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="ltr:rotate-180">
      <path d="M15 6l-6 6 6 6" />
    </svg>
  );
}

function Body({ funnel, rows, marks }: { funnel: Funnel; rows: number; marks: Marks }) {
  const { ref, size } = useSize<HTMLDivElement>();
  const across = rows === 1 && (size?.width ?? 0) >= ACROSS_WIDTH;
  const { ref: list, overflowing: dense } = useOverflowing<HTMLOListElement>(
    `${String(funnel.steps.length)}|${String(size?.width)}|${String(size?.height)}|${String(across)}`,
  );
  const layout: Layout = across ? 'across' : dense ? 'dense' : 'rows';
  return (
    <div ref={ref} className="flex min-h-0 flex-1 flex-col">
      <ol
        ref={list}
        aria-label={funnelText(funnel)}
        onKeyDown={(event) => moveMarkFocus(event, across ? 'x' : 'y')}
        style={{ '--rows': funnel.steps.length } as CSSProperties}
        className={`flex min-h-0 flex-1 pt-0.5 ${across ? 'flex-row items-stretch' : 'flex-col overflow-y-auto in-[.answer-stage]:justify-evenly in-[.answer-stage]:[container-type:size]'}`}
      >
        {layout === 'dense' && <DenseHead />}
        {funnel.steps.map((step, index) =>
          across ? (
            <AcrossStep key={`${String(index)}-${step.name}`} step={step} index={index} funnel={funnel} marks={marks} />
          ) : (
            <RowStep key={`${String(index)}-${step.name}`} step={step} index={index} funnel={funnel} layout={layout} marks={marks} />
          ),
        )}
      </ol>
    </div>
  );
}

/** A funnel: each step's count and share of the first, and the conversion between steps (charts.md, "Funnel"). */
export function FunnelChart({ result, visual, rows }: FunnelChartProps) {
  const computed = computeFunnel(result, visual);
  const marks = useMarks(result, resolveAxes(result, 'funnel', visual).x);
  if (!computed.ok) {
    return <ChartProblemView problem={computed.problem} />;
  }
  return <Body funnel={computed.funnel} rows={rows} marks={marks} />;
}
