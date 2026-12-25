import { useState } from 'react';

import type { BuilderBreakdown, BuilderMeasure } from '../../api/builder';
import { inputClass } from '../../components/form';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { isWritten, nameToSave } from './defaultNames';
import { textProblem } from './fieldProblems';
import { Field, FieldError } from './Options';

/** "الاسم في النتيجة": what the answer calls a choice. It says the choice's own words until somebody writes others. */
export function useResultName(choice: BuilderMeasure | BuilderBreakdown, words: string, taken: readonly string[]) {
  const { kept } = useBuilderEnv();
  const written = isWritten(choice) ? choice.as : null;
  const [text, setText] = useState(written);
  const typed = text?.trim() ?? '';
  const problem = typed === '' ? null : taken.includes(typed) ? 'builder.err.duplicate' : textProblem('name', typed);
  return {
    ready: problem === null,
    toSave: (byDefault: string) => nameToSave(typed, choice, byDefault, kept),
    /** The name it goes by while other things about it are picked: what is typed here waits for "تم". */
    standing: (byDefault: string) => nameToSave(written ?? '', choice, byDefault, kept),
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
