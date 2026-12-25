import type { ChartType, QueryResult, VisualConfig } from '../../api/types';
import { ChartTypeIcon } from '../../components/ChartTypeIcon';
import { t } from '../../i18n';
import { isKpiLike } from './cardKind';
import { LINE_ACTION } from './cardTools';
import { drawingFace } from './drawingFace';

/** One of a few choices on a line: quiet words beside their icons, the chosen one filled. */
export const CHOICE = `${LINE_ACTION} aria-pressed:bg-nav-on aria-pressed:font-semibold aria-pressed:text-ink`;

interface FormSwitchProps {
  form: ChartType;
  /** What the answer can be drawn as (`answerForms`). */
  forms: readonly ChartType[];
  /** The answer, which decides how its bars lie. */
  visual: VisualConfig;
  result: QueryResult | undefined;
  onChange: (form: ChartType) => void;
  className?: string;
}

/** How an answer is drawn, on its own page and enlarged. */
export function FormSwitch({ form, forms, visual, result, onChange, className = '' }: FormSwitchProps) {
  // A number over its series is a type that names no drawing.
  const face = (one: ChartType) => (isKpiLike(one) ? { word: t('question.view_chart'), icon: 'area' as const } : drawingFace(one, visual, result));
  return (
    <div role="group" aria-label={t('question.view')} className={`ms-auto flex flex-wrap items-center gap-0.5 max-phone:ms-0 ${className}`}>
      {forms.map((one) => (
        <button key={one} type="button" aria-pressed={one === form} onClick={() => onChange(one)} className={CHOICE}>
          <ChartTypeIcon type={face(one).icon} />
          {face(one).word}
        </button>
      ))}
    </div>
  );
}
