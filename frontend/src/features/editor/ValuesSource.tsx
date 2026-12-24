import { lazy, Suspense } from 'react';

import { Field, inputClass } from '../../components/form';
import { Skeleton } from '../../components/Skeleton';
import { t, type MessageKey } from '../../i18n';
import { LockLine } from '../dashboards/Lock';
import { queryUnread, VALUES_SOURCES, withSource, type FilterDraft, type ValuesSource } from './filterInput';
import { LinkedFilterField } from './LinkedFilterField';
import type { LinkEditor } from './linkedFilters';
import { Segmented } from './Segmented';
import type { Preview } from './usePreview';

// The SQL editor and the preview load only for who picks "من استعلام".
const ValuesQueryEditor = lazy(() => import('./ValuesQueryEditor').then((module) => ({ default: module.ValuesQueryEditor })));
const LinkedFilterQuery = lazy(() => import('./LinkedFilterQuery').then((module) => ({ default: module.LinkedFilterQuery })));

export const SOURCE_LABEL: Record<ValuesSource, MessageKey> = {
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
  link?: LinkEditor;
  draft: FilterDraft;
  /** A failed check of the query before saving. */
  error: MessageKey | undefined;
  /** The dashboard's project, where a new query starts. */
  defaultProjectId: number | null;
  onChange: (draft: FilterDraft) => void;
  /** The query's preview, which the screen draws in its own column. */
  preview: Preview;
  /** The preview button is the screen's one primary action right now. */
  previewPrimary: boolean;
  queryLocked: boolean;
}

/** Where the viewer's values come from: typed, a fixed list, or a query (DESIGN.md, Filter values source). */
export function ValuesSourceGroup({ draft, error, defaultProjectId, onChange, preview, previewPrimary, queryLocked, link }: ValuesSourceGroupProps) {
  const held = draft.kept !== undefined;
  return (
    <div className="flex min-w-0 flex-col gap-3 @min-[560px]:col-span-2">
      {/* On phones the label sits over the tray, which is too wide to share a row with it. */}
      <div className="max-w-lg [&>div]:flex-col [&>div]:items-start">
        <Segmented
          label={t('filters.source')}
          value={draft.source}
          options={VALUES_SOURCES}
          optionLabel={(source) => t(SOURCE_LABEL[source])}
          onChange={(source) => onChange(withSource(draft, source, defaultProjectId))}
          disabled={held}
          locked={queryLocked && !held ? { option: 'query', reason: t('lock.values_none') } : undefined}
        />
      </div>
      <p className="text-label text-muted">{t(HINT[draft.source])}</p>
      {/* Held for its database, not for what the admin set up, which the line above the filter says. */}
      {queryUnread(draft.kept) && <LockLine>{t('lock.values')}</LockLine>}
      {link && !queryLocked && <LinkedFilterField link={link} draft={draft} onChange={onChange} />}
      {draft.source === 'fixed' && (
        <Field label={t('filters.allowed_values')} hint={t('filters.allowed_values_hint')}>
          {(props) => (
            <textarea
              {...props}
              rows={3}
              disabled={held}
              value={draft.allowedText}
              onChange={(event) => onChange({ ...draft, allowedText: event.target.value })}
              className={inputClass}
            />
          )}
        </Field>
      )}
      {draft.source === 'query' && !held && (
        <Suspense fallback={<Skeleton lines={4} />}>
          {link?.member ? (
            <LinkedFilterQuery draft={draft} onChange={onChange} databases={link.databases} />
          ) : (
            <ValuesQueryEditor draft={draft} onChange={onChange} error={error} preview={preview} previewPrimary={previewPrimary} />
          )}
        </Suspense>
      )}
    </div>
  );
}
