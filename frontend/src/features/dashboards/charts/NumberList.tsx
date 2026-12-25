import { isNumericCell } from './format';
import { widestFigure, type NamedNumber } from './kpi';
import { Figure } from './kpiParts';
import { numbersAcross } from './numbersAcross';

interface NumberListProps {
  numbers: readonly NamedNumber[];
  /** `visual_config.money`: which of them are amounts. */
  money: readonly string[];
  /** The card's height in board rows. */
  rows: number;
}

// On a board each has at least 8.5rem and its lines share the card's height, so none is left under the foot. A phone's
// card grows instead, one number under another.
const LIST =
  'grid gap-x-6 gap-y-1.5 max-phone:[--figure-max:40px] [--across:1] grid-cols-[repeat(var(--across),minmax(0,1fr))] phone:min-h-0 phone:flex-1 phone:auto-rows-[minmax(2.5rem,1fr)] phone:@min-[18.5rem]:[--across:var(--fits-2)] phone:@min-[28.5rem]:[--across:var(--fits-3)] phone:@min-[38.5rem]:[--across:var(--fits-4)] phone:@min-[58.5rem]:[--across:var(--fits-6)]';
const FIGURE = 'text-[length:max(18px,min(20cqi,var(--figure-max,64px),(100cqb-1.5rem)*0.9))]';

// Alone on a page they stand one under another between hairlines and share its height, down to a row that scrolls.
const STAGE = 'in-[.answer-stage]:min-h-0 in-[.answer-stage]:flex-1 in-[.answer-stage]:grid-cols-1 in-[.answer-stage]:auto-rows-[minmax(5.5rem,1fr)] in-[.answer-stage]:gap-0';
const STAGE_ITEM = 'in-[.answer-stage]:flex in-[.answer-stage]:flex-col in-[.answer-stage]:justify-center in-[.answer-stage]:[container-type:size] in-[.answer-stage]:[&+div]:border-t in-[.answer-stage]:border-seam';
const STAGE_FIGURE = 'in-[.answer-stage]:text-[length:max(32px,min(66cqb,100cqb-2.75rem))]';

/** Several numbers of one row, each under its name and all in one size. */
export function NumberList({ numbers, money, rows }: NumberListProps) {
  const widest = widestFigure(numbers, money);
  return (
    <dl style={numbersAcross(numbers.length, rows)} className={`${LIST} ${STAGE}`}>
      {numbers.map(({ column, name, cell }) => (
        <div key={column} className={`min-w-0 [container-type:inline-size] phone:[container-type:size] ${STAGE_ITEM}`}>
          <dt className="truncate text-label text-muted in-[.answer-stage]:text-title in-[.answer-stage]:text-ink-2" title={name}>
            {name}
          </dt>
          <dd className="flex">
            <span dir={isNumericCell(cell) ? 'ltr' : 'auto'} className={`font-figure ${FIGURE} leading-[1.08] font-bold ${STAGE_FIGURE} ${cell === null ? 'text-muted' : ''}`}>
              <Figure cell={cell} money={money.includes(column)} fit={widest} />
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
