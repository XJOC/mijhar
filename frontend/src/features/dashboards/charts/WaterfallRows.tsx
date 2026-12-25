import { Amount } from '../../../components/Amount';
import { t } from '../../../i18n';
import { MarkButton, markRowClass } from '../MarkButton';
import { moveMarkFocus } from '../drill';
import type { Marks } from '../drillContext';
import { Triangle } from './kpiParts';
import type { Waterfall, WaterfallStep } from './waterfall';

const FILL = { good: 'bg-up', bad: 'bg-down', flat: 'bg-muted', total: 'bg-series-1' };
const INK = { good: 'text-up', bad: 'text-down', flat: 'text-muted', total: 'text-ink' };

function Bridge({ step, last, position }: { step: WaterfallStep; last: boolean; position: (n: number) => number }) {
  const start = position(step.from);
  const end = position(step.to);
  return (
    <span dir="ltr" aria-hidden="true" className="relative flex h-full min-w-0 flex-1 items-center">
      <span className="absolute inset-y-0 w-px bg-seam-strong" style={{ left: position(0) + '%' }} />
      {!last && <span className="absolute top-1/2 h-full w-px bg-prev" style={{ left: end + '%' }} />}
      <span
        className={`absolute h-3.5 min-w-px rounded-hair ${FILL[step.tone]}`}
        style={{ left: Math.min(start, end) + '%', width: Math.abs(start - end) + '%' }}
      />
    </span>
  );
}

export function StepFigure({ step, money }: { step: WaterfallStep; money: boolean }) {
  return (
    <span dir="ltr" className={`inline-flex items-center justify-end gap-0.75 font-figure text-figure font-medium whitespace-nowrap ${INK[step.tone]}`}>
      {step.tone !== 'total' && step.delta !== 0 && <Triangle up={step.delta > 0} />}
      {money ? <Amount>{step.text}</Amount> : step.text}
    </span>
  );
}

export function WaterfallRows({ chart, label, marks }: { chart: Waterfall; label: string; marks: Marks }) {
  const { steps, money } = chart;
  const values = steps.map((step) => step.to);
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const position = (n: number) => (n - low) / (high - low || 1) * 100;
  return (
    <ol aria-label={label} onKeyDown={(e) => moveMarkFocus(e, 'y')} className="grid min-h-0 flex-1 auto-rows-[minmax(22px,1fr)] grid-cols-[fit-content(40%)_minmax(24px,1fr)_max-content] gap-x-2 overflow-auto">
      {steps.map((step, index) => {
        const hint = [step.name, step.text, t('waterfall.after'), step.balance, marks.hint(index)].filter(Boolean).join(' · ');
        return (
          <li key={index} className={`col-span-3 grid grid-cols-subgrid items-center text-label text-ink-2 ${markRowClass(marks, index)}`} title={hint}>
            <MarkButton marks={marks} index={index} name={step.name} figure={step.text} />
            <span className="min-w-0 truncate">{step.name}</span>
            <Bridge step={step} last={index === steps.length - 1} position={position} />
            <StepFigure step={step} money={money} />
          </li>
        );
      })}
    </ol>
  );
}
