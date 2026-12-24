import type { ChartType } from '../../api/types';
import { ChartTypeIcon } from '../../components/ChartTypeIcon';
import { t } from '../../i18n';
import { CHART_TYPE_LABEL } from '../editor/chartTypes';
import { isKpiLike } from './cardKind';
import { LINE_ACTION } from './cardTools';

interface FormSwitchProps {
  form: ChartType;
  /** What the answer can be drawn as (`answerForms`). */
  forms: readonly ChartType[];
  onChange: (form: ChartType) => void;
}

/** A drawing's word: its type's, or "الرسم" for a number over its series, whose type names no drawing. */
const formWord = (form: ChartType) => t(isKpiLike(form) ? 'question.view_chart' : CHART_TYPE_LABEL[form]);

/** How an answer is drawn, on its own page and enlarged: words beside their icons, the chosen one filled. */
export function FormSwitch({ form, forms, onChange }: FormSwitchProps) {
  return (
    <div role="group" aria-label={t('question.view')} className="ms-auto flex flex-wrap items-center gap-0.5 max-phone:ms-0">
      {forms.map((one) => (
        <button
          key={one}
          type="button"
          aria-pressed={one === form}
          onClick={() => onChange(one)}
          className={`${LINE_ACTION} aria-pressed:bg-nav-on aria-pressed:font-semibold aria-pressed:text-ink`}
        >
          <ChartTypeIcon type={isKpiLike(one) ? 'area' : one} />
          {formWord(one)}
        </button>
      ))}
    </div>
  );
}
