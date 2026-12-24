import { lazy, Suspense } from 'react';

import type { DashboardFilter } from '../../api/types';
import { Button } from '../../components/Button';
import { t, type MessageKey } from '../../i18n';
import type { VisualReason } from '../builder/suggestVisual';
import { CHART_TYPE_LABEL } from './chartTypes';
import type { BuilderCard } from './useBuilderCard';
import type { WidgetForm } from './widgetInput';

// The builder is its own chunk: a SQL card never downloads it, a builder card or a new card on MySQL does.
const QuestionPanel = lazy(() => import('../builder/QuestionPanel'));

export type Side = 'question' | 'display';

/** Keep display settings one action away from the question. */
export function BuilderSwitch({ side, onSide }: { side: Side; onSide: (side: Side) => void }) {
  const sides: Side[] = ['question', 'display'];
  return (
    <div className="shrink-0">
      <div role="group" aria-label={t('builder.switch')} className="flex gap-0.5 rounded-md border border-seam bg-bg p-0.75">
        {sides.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={side === value}
            onClick={() => onSide(value)}
            className="h-option flex-1 rounded-sm px-2.5 text-label text-muted transition-colors duration-150 ease-standard hover:text-ink aria-pressed:bg-panel-2 aria-pressed:font-medium aria-pressed:text-ink aria-pressed:shadow-[inset_0_0_0_1px_var(--color-seam-strong)] max-phone:h-field"
          >
            {t(value === 'question' ? 'builder.side_question' : 'builder.side_display')}
          </button>
        ))}
      </div>
    </div>
  );
}

interface QuestionSideProps {
  builder: BuilderCard;
  filters: readonly DashboardFilter[];
  projectId: number;
}

/** The four steps, loaded when first shown. */
export function QuestionSide({ builder, filters, projectId }: QuestionSideProps) {
  if (builder.def === null) {
    return null;
  }
  return (
    <Suspense fallback={<div role="status" aria-busy="true" aria-label={t('builder.loading_schema')} className="px-4 py-3 text-muted">{t('builder.pick_table')}</div>}>
      <QuestionPanel
        def={builder.def}
        onDef={builder.setDef}
        projectId={projectId}
        filters={filters}
        schema={builder.schema}
        labels={builder.labels}
        missing={builder.missing}
        admin={builder.admin}
        limited={builder.limited}
        values={builder.values}
      />
    </Suspense>
  );
}

const WHY: Record<VisualReason, MessageKey> = {
  date_breakdown: 'builder.why.date_breakdown',
  category_breakdown: 'builder.why.category_breakdown',
  single_measure: 'builder.why.single_measure',
  two_breakdowns: 'builder.why.two_breakdowns',
  several_measures: 'builder.why.several_measures',
  no_summary: 'builder.why.no_summary',
};

/**
 * Under the type tiles. Until a type is picked the suggestion is applied and this says why; after that it only
 * offers the suggestion, and nothing changes on its own.
 */
export function SuggestionLine({ builder, form }: { builder: BuilderCard; form: WidgetForm }) {
  const { suggestion } = builder;
  if (suggestion === null) {
    return null;
  }
  const type = t(CHART_TYPE_LABEL[suggestion.type]);
  const why = t(WHY[suggestion.reason]);
  if (!builder.picked) {
    return <p className="text-label text-muted text-pretty">{t('builder.suggest_applied').replace('{type}', type).replace('{why}', why)}</p>;
  }
  if (suggestion.type === form.chart_type) {
    return null;
  }
  return (
    <div className="flex items-center justify-between gap-2 text-label text-muted">
      <span className="text-pretty">{t('builder.suggest_offer').replace('{type}', type).replace('{why}', why)}</span>
      <Button onClick={builder.applySuggested} className="shrink-0 border-transparent text-ink-2">
        {t('builder.suggest_use')}
      </Button>
    </div>
  );
}
