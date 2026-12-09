import { useId } from 'react';

import { inputClass } from '../../components/form';
import { LABEL_MAX_CHARS } from './labelsForm';

interface LabelFieldProps {
  /** The table or column as the database names it. */
  original: string;
  value: string;
  readOnly: boolean;
  onChange: (value: string) => void;
}

/** The original name in mono, and the field for the name to show with it; on a phone the field sits under the name. */
export function LabelField({ original, value, readOnly, onChange }: LabelFieldProps) {
  const id = useId();
  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-x-3 gap-y-1 max-phone:grid-cols-1">
      <label htmlFor={id} title={original} className="truncate text-start text-label text-ink-2">
        <bdi dir="ltr" className="font-mono text-mono-small">
          {original}
        </bdi>
      </label>
      <input
        id={id}
        type="text"
        dir="auto"
        value={value}
        maxLength={LABEL_MAX_CHARS}
        readOnly={readOnly}
        placeholder={original}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
        className={`${inputClass} max-phone:min-h-11`}
      />
    </div>
  );
}
