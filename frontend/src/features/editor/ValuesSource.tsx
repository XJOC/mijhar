import { lazy, Suspense } from 'react';

import { Field, inputClass } from '../../components/form';
import { Skeleton } from '../../components/Skeleton';
import { t, type MessageKey } from '../../i18n';
import { VALUES_SOURCES, withSource, type FilterDraft, type ValuesSource } from './filterInput';
import { Segmented } from './Segmented';

// The SQL editor and the preview load only for an admin who picks "من استعلام".
const ValuesQueryEditor = lazy(() => import('./ValuesQueryEditor').then((module) => ({ default: module.ValuesQueryEditor })));

const LABEL: Record<ValuesSource, MessageKey> = {
  typed: 'filters.source_typed',
  fixed: 'filters.source_fixed',
  query: 'filters.source_query',
};

const HINT: Record<ValuesSource, MessageKey> = {
  typed: 'filters.source_typed_hint',
  fixed: 'filters.source_fixed_hint',
  query: 'filters.source_query_hint',
};

interface ValuesSourceGroupProps {
  draft: FilterDraft;
  /** A failed check of the query before saving. */
  error: MessageKey | undefined;
  /** The dashboard's project, where a new query starts. */
  defaultProjectId: number | null;
  onChange: (draft: FilterDraft) => void;
}

/** Where the viewer's values come from: typed, a fixed list, or a query (DESIGN.md, Filter values source). */
export function ValuesSourceGroup({ draft, error, defaultProjectId, onChange }: ValuesSourceGroupProps) {
  return (
    <div className="flex flex-col gap-3 sm:col-span-2">
      {/* On phones the label sits over the tray, which is too wide to share a row with it. */}
      <div className="max-w-lg max-phone:[&>div]:flex-col max-phone:[&>div]:items-start">
        <Segmented
          label={t('filters.source')}
          value={VALUES_SOURCES.indexOf(draft.source)}
          options={[0, 1, 2]}
          optionLabel={(index) => t(LABEL[VALUES_SOURCES[index] ?? 'typed'])}
          onChange={(index) => onChange(withSource(draft, VALUES_SOURCES[index] ?? 'typed', defaultProjectId))}
        />
      </div>
      <p className="text-label text-muted">{t(HINT[draft.source])}</p>
      {draft.source === 'fixed' && (
        <Field label={t('filters.allowed_values')} hint={t('filters.allowed_values_hint')}>
          {(props) => (
            <textarea
              {...props}
              rows={3}
              value={draft.allowedText}
              onChange={(event) => onChange({ ...draft, allowedText: event.target.value })}
              className={inputClass}
            />
          )}
        </Field>
      )}
      {draft.source === 'query' && (
        <Suspense fallback={<Skeleton lines={4} />}>
          <ValuesQueryEditor draft={draft} onChange={onChange} error={error} />
        </Suspense>
      )}
    </div>
  );
}
