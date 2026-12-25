import { useContext, useId, useMemo, useState } from 'react';

import type { QueryResult, VisualConfig } from '../../../api/types';
import { currencyName } from '../../../components/currency';
import { t, type MessageKey } from '../../../i18n';
import { CardContext } from '../drillContext';
import { PivotLevelsGrid } from './PivotLevelsGrid';
import { computePivotSource } from './pivotSource';

type Props = {
  result: QueryResult;
  visual: VisualConfig;
  title: string;
  onReady?: ((element: HTMLElement | null) => void) | undefined;
};

type Source = Extract<ReturnType<typeof computePivotSource>, { ok: true }>;

type MeasureProps = Pick<Props, 'onReady'> & { source: Source; select: (name: string) => void };

function Measure({ source, select, onReady }: MeasureProps) {
  const description = useId();
  const { measure, measures, money, column } = source;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-1">
      <div className="min-w-0 flex-1 basis-60 wrap-anywhere" aria-live="polite" aria-atomic="true">
        <h3 ref={onReady} tabIndex={-1} className="max-phone:scroll-mt-16 max-[320px]:scroll-mt-28 text-control font-semibold text-ink">
          <bdi>{measure.as}</bdi> {t('pivotScreen.by')} <bdi>{column}</bdi>
          {money && <span className="font-normal text-ink-2"> · {currencyName()}</span>}
        </h3>
        <p id={description} className="text-label text-muted">{t(`pivotScreen.${measure.fn}`)}</p>
      </div>
      {measures.length > 1 && (
        <label className="flex w-full min-w-0 flex-col gap-1 text-control font-medium @sm:flex-row @sm:items-center @sm:gap-2 @xl:w-auto @xl:min-w-80">
          {t('pivotScreen.metric')}
          <select
            value={measure.as}
            aria-describedby={description}
            onChange={event => select(event.currentTarget.value)}
            className="min-h-11 min-w-0 flex-auto rounded-md border border-seam-strong bg-panel px-3 text-ink"
          >
            {measures.map(m => <option key={m.as} value={m.as} dir="auto">{m.as}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

function problem(reason: string): MessageKey {
  switch (reason) {
    case 'empty': return 'pivotScreen.empty';
    case 'truncated': return 'pivot.cut';
    case 'duplicate': return 'pivotScreen.duplicate';
    case 'rows':
    case 'cols':
    case 'levels': return 'pivotScreen.limit';
    default: return 'pivotScreen.shape';
  }
}

function Snapshot({ result, visual, title, onReady }: Props) {
  const [metric, select] = useState(visual.y[0]);
  const source = useMemo(() => computePivotSource(result, visual, metric), [result, visual, metric]);
  if (!source.ok) {
    return (
      <p role={source.problem === 'empty' ? 'status' : 'alert'} className="py-4 text-body text-ink-2">
        {t(problem(source.problem))}
      </p>
    );
  }
  return (
    <div className="@container flex min-w-0 shrink-0 flex-col gap-2">
      <Measure source={source} select={select} onReady={onReady} />
      <PivotLevelsGrid tree={source.tree} title={title} levels={source.levels} money={source.money} totals={visual.totals} />
    </div>
  );
}

export function PivotSource(props: Props) {
  const { id } = useContext(CardContext);
  const { result, visual } = props;
  // A cached result can replace the previous scope without an intervening loading state.
  const [seen, setSeen] = useState({ result, revision: 0 });
  if (seen.result !== result) {
    setSeen({ result, revision: seen.revision + 1 });
    return null;
  }
  const scope = JSON.stringify([id, seen.revision, visual.x, visual.col_col, visual.pivot_levels, visual.y]);
  return <Snapshot key={scope} {...props} />;
}
