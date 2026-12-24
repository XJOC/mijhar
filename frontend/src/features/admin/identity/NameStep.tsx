import { useId } from 'react';

import { t } from '../../../i18n';
import { NAME_LIMIT, nameLength, type Verdict } from './draft';
import { Hint, Line, NextStep } from './ui';

interface NameStepProps {
  name: string;
  problem: Verdict['name'];
  onName: (name: string) => void;
  onNext: (step: number) => void;
}

export function NameStep({ name, problem, onName, onNext }: NameStepProps) {
  const hint = useId();
  return (
    <>
      <div className="relative flex items-center">
        <input
          value={name}
          autoComplete="off"
          aria-label={t('identity.step_name')}
          aria-describedby={hint}
          aria-invalid={problem !== null}
          onChange={(event) => onName(event.target.value)}
          className="h-field w-full rounded-md border border-seam-strong bg-panel ps-2.5 pe-14 text-control transition-colors duration-150 ease-standard hover:border-muted focus:border-accent focus:outline-none aria-[invalid=true]:border-down"
        />
        {/* The direction is on the inside: it would turn "end" around on the box that is placed. */}
        <span className={`pointer-events-none absolute end-2.5 font-figure text-figure-small ${problem === 'long' ? 'text-down' : 'text-muted'}`}>
          <bdi dir="ltr">{`${String(nameLength(name))}/${String(NAME_LIMIT)}`}</bdi>
        </span>
      </div>
      {problem !== null && <Line tone="bad">{problem === 'empty' ? t('identity.name_error') : `${t('errors.identity_name_too_long')}.`}</Line>}
      <div id={hint}>
        <Hint>{t('identity.name_hint')}</Hint>
      </div>
      <NextStep to={1} onOpen={onNext} />
    </>
  );
}
