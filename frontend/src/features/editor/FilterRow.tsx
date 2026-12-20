import type { FilterKind } from '../../api/types';
import { Button } from '../../components/Button';
import { Field, inputClass } from '../../components/form';
import { t, type MessageKey } from '../../i18n';
import { LockLine } from '../dashboards/Lock';
import { subjectKey, useSubject } from '../questions/words';
import { FILTER_KINDS, queryUnread, type FilterDraft } from './filterInput';
import type { LinkEditor } from './linkedFilters';
import { RangeToField } from './RangeToField';
import { Segmented } from './Segmented';
import type { Preview } from './usePreview';
import { ValuesSourceGroup } from './ValuesSource';

const KIND_LABEL: Record<FilterKind, MessageKey> = {
  text: 'filters.kind_text',
  number: 'filters.kind_number',
  date: 'filters.kind_date',
};

interface FilterRowProps {
  link?: LinkEditor;
  draft: FilterDraft;
  nameError: MessageKey | undefined;
  /** A failed check of the values query before saving. */
  sourceError: MessageKey | undefined;
  /** A pairing the server would refuse. */
  rangeError: MessageKey | undefined;
  /** The filters this one may end a period with. */
  rangeChoices: readonly string[];
  /** The dashboard's project, where a new values query starts. */
  defaultProjectId: number | null;
  onChange: (draft: FilterDraft) => void;
  onRemove: () => void;
  preview: Preview;
  previewPrimary: boolean;
  queryLocked: boolean;
}

/** One filter of the dashboard; nothing is sent until the whole list is saved. A held one is only read. */
export function FilterRow({ draft, nameError, sourceError, rangeError, rangeChoices, defaultProjectId, onChange, onRemove, preview, previewPrimary, queryLocked, link }: FilterRowProps) {
  const held = draft.kept !== undefined;
  const subject = useSubject();
  // A query of a database they do not use says so under its source instead.
  const unread = queryUnread(draft.kept);
  return (
    <div className="grid grid-cols-1 gap-3 @min-[560px]:grid-cols-2">
      {held && !unread && <LockLine className="@min-[560px]:col-span-2">{t('lock.filter')}</LockLine>}
      <fieldset disabled={held} className="contents">
      <Field label={t(queryLocked ? 'build.filter_name' : 'filters.name')} hint={t(queryLocked ? 'build.filter_name_hint' : subjectKey(subject, 'filters.name_hint'))} error={nameError === undefined ? undefined : subjectKey(subject, nameError)}>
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
      <RangeToField draft={draft} choices={rangeChoices} error={rangeError === undefined ? undefined : subjectKey(subject, rangeError)} onChange={onChange} />
      </fieldset>
      <ValuesSourceGroup link={link} draft={draft} error={sourceError} defaultProjectId={defaultProjectId} onChange={onChange} preview={preview} previewPrimary={previewPrimary} queryLocked={queryLocked} />
      {!held && (
        <div className="@min-[560px]:col-span-2">
          <Button variant="danger" onClick={onRemove}>
            {t('filters.remove')}
          </Button>
        </div>
      )}
    </div>
  );
}

function FilterKindFields({ draft, onChange }: Pick<FilterRowProps, 'draft' | 'onChange'>) {
  return (
    <>
      <div className="[&>div]:flex-col [&>div]:items-start">
        <Segmented
          label={t('filters.kind')}
          value={draft.kind}
          options={FILTER_KINDS}
          optionLabel={(kind) => t(KIND_LABEL[kind])}
          onChange={(kind) => onChange({ ...draft, kind })}
        />
      </div>
      <div className="[&>div]:flex-col [&>div]:items-start">
        <Segmented
          label={t('filters.choice')}
          value={draft.multiple ? 'many' : 'one'}
          options={['one', 'many'] as const}
          optionLabel={(choice) => t(choice === 'many' ? 'filters.choice_many' : 'filters.choice_one')}
          onChange={(choice) => onChange({ ...draft, multiple: choice === 'many' })}
        />
      </div>
    </>
  );
}
