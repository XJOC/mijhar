import type { FilterKind } from '../../api/types';
import { Button } from '../../components/Button';
import { Checkbox, Field, inputClass } from '../../components/form';
import { t, type MessageKey } from '../../i18n';
import { FILTER_KINDS, type FilterDraft } from './filterInput';
import { ValuesSourceGroup } from './ValuesSource';

const KIND_LABEL: Record<FilterKind, MessageKey> = {
  text: 'filters.kind_text',
  number: 'filters.kind_number',
  date: 'filters.kind_date',
};

interface FilterRowProps {
  draft: FilterDraft;
  nameError: MessageKey | undefined;
  /** A failed check of the values query before saving. */
  sourceError: MessageKey | undefined;
  /** The dashboard's project, where a new values query starts. */
  defaultProjectId: number | null;
  onChange: (draft: FilterDraft) => void;
  onRemove: () => void;
}

/** One filter of the dashboard; nothing is sent until the whole list is saved. */
export function FilterRow({ draft, nameError, sourceError, defaultProjectId, onChange, onRemove }: FilterRowProps) {
  return (
    <li className="grid grid-cols-1 gap-3 py-3 sm:grid-cols-2">
      <Field label={t('filters.name')} hint={t('filters.name_hint')} error={nameError}>
        {(props) => (
          <input
            {...props}
            dir="ltr"
            value={draft.name}
            onChange={(event) => onChange({ ...draft, name: event.target.value })}
            className={`${inputClass} font-mono`}
          />
        )}
      </Field>
      <Field label={t('filters.label')} hint={t('filters.label_hint')}>
        {(props) => (
          <input {...props} value={draft.label} onChange={(event) => onChange({ ...draft, label: event.target.value })} className={inputClass} />
        )}
      </Field>
      <FilterKindFields draft={draft} onChange={onChange} />
      <ValuesSourceGroup draft={draft} error={sourceError} defaultProjectId={defaultProjectId} onChange={onChange} />
      <div className="sm:col-span-2">
        <Button variant="danger" onClick={onRemove}>
          {t('filters.remove')}
        </Button>
      </div>
    </li>
  );
}

function FilterKindFields({ draft, onChange }: Pick<FilterRowProps, 'draft' | 'onChange'>) {
  return (
    <>
      <Field label={t('filters.kind')}>
        {(props) => (
          <select
            {...props}
            value={draft.kind}
            onChange={(event) => {
              const kind = FILTER_KINDS.find((item) => item === event.target.value);
              if (kind !== undefined) {
                onChange({ ...draft, kind });
              }
            }}
            className={inputClass}
          >
            {FILTER_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {t(KIND_LABEL[kind])}
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="flex items-end pb-2">
        <Checkbox label={t('filters.multiple')} checked={draft.multiple} onChange={(multiple) => onChange({ ...draft, multiple })} />
      </div>
    </>
  );
}
