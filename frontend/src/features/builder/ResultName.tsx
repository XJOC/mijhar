import { useState } from 'react';

import type { BuilderBreakdown, BuilderMeasure } from '../../api/builder';
import { inputClass } from '../../components/form';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { isWritten, nameToSave } from './defaultNames';
import { textProblem } from './fieldProblems';
import { Field, FieldError } from './Options';

/** "الاسم في النتيجة": what the answer calls a choice. It says the choice's own words until somebody writes others. */
export function useResultName(initial: BuilderMeasure | BuilderBreakdown, words: string, taken: readonly string[]) {
  const { kept } = useBuilderEnv();
  const [text, setText] = useState(isWritten(initial) ? initial.as : null);
  const typed = text?.trim() ?? '';
  const problem = typed === '' ? null : taken.includes(typed) ? 'builder.err.duplicate' : textProblem('name', typed);
  return {
    ready: problem === null,
    toSave: (byDefault: string) => nameToSave(typed, initial, byDefault, kept),
    field: (
      <>
        <Field label={t('builder.result_name')}>
          {(id) => (
            <input
              id={id}
              value={text ?? words}
              onChange={(event) => setText(event.target.value === words ? null : event.target.value)}
              placeholder={words}
              dir="auto"
              spellCheck={false}
              aria-invalid={problem !== null}
              className={inputClass}
            />
          )}
        </Field>
        {problem !== null && <FieldError>{t(problem)}</FieldError>}
      </>
    ),
  };
}
