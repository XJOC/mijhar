import { useId, useState, type FormEvent } from 'react';

import { saveTableLabels } from '../../api/builder';
import type { SchemaTable } from '../../api/types';
import { Button, IconButton } from '../../components/Button';
import { RequestError } from '../../components/form';
import { Icon } from '../../components/icons';
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { buildLabelIndex } from '../builder/labels';
import { LabelField } from './LabelField';
import { draftToInput, initialDraft, isDirty, type LabelDraft } from './labelsForm';
import { labelsQueryKey, useLabels } from './labelsQuery';

interface LabelsFormProps {
  projectId: number;
  table: SchemaTable;
  start: LabelDraft;
  onClose: () => void;
}

function LabelsForm({ projectId, table, start, onClose }: LabelsFormProps) {
  const [draft, setDraft] = useState(start);
  const columnNames = table.columns.map((column) => column.name);
  const save = useAdminMutation(
    () => saveTableLabels(projectId, table.name, draftToInput(draft, columnNames)),
    [labelsQueryKey(projectId)],
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!save.isPending && isDirty(draft, start, columnNames)) {
      save.mutate(undefined, { onSuccess: onClose });
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3.5 py-3">
        <section aria-label={t('explorer.names_table')} className="flex flex-col gap-2">
          <h3 className="text-label font-medium text-muted">{t('explorer.names_table')}</h3>
          <LabelField
            original={table.name}
            value={draft.table}
            readOnly={save.isPending}
            onChange={(value) => setDraft({ ...draft, table: value })}
          />
        </section>
        {columnNames.length > 0 && (
          <section aria-label={t('explorer.names_columns')} className="flex flex-col gap-2">
            <h3 className="text-label font-medium text-muted">{t('explorer.names_columns')}</h3>
            {columnNames.map((name) => (
              <LabelField
                key={name}
                original={name}
                value={draft.columns[name] ?? ''}
                readOnly={save.isPending}
                onChange={(value) => setDraft({ ...draft, columns: { ...draft.columns, [name]: value } })}
              />
            ))}
          </section>
        )}
      </div>
      <footer className="flex flex-wrap items-center gap-3 border-t border-seam px-3.5 py-2.5">
        <Button type="submit" variant="primary" disabled={save.isPending || !isDirty(draft, start, columnNames)}>
          {save.isPending ? t('form.saving') : t('explorer.names_save')}
        </Button>
        <Button onClick={onClose} disabled={save.isPending}>
          {t('action.cancel')}
        </Button>
        <RequestError error={save.error} />
      </footer>
    </form>
  );
}

interface LabelsPanelProps {
  projectId: number;
  table: SchemaTable;
  onClose: () => void;
}

function LabelsBody({ projectId, table, onClose }: LabelsPanelProps) {
  const labels = useLabels(projectId);
  if (labels.isPending) {
    return (
      <div className="p-3.5">
        <Skeleton lines={5} />
      </div>
    );
  }
  if (labels.isError) {
    return (
      <div className="px-3.5">
        <ErrorState error={labels.error} onRetry={() => void labels.refetch()} />
      </div>
    );
  }
  const columnNames = table.columns.map((column) => column.name);
  const start = initialDraft(buildLabelIndex(labels.data, { tables: [table] }), table.name, columnNames);
  return <LabelsForm projectId={projectId} table={table} start={start} onClose={onClose} />;
}

/**
 * The admin's form for the names of one table and its columns, open in the page
 * above the rows. One save replaces them all. It waits for the saved names
 * before showing any field, because saving a form that started empty would
 * erase the names it never saw.
 */
export function LabelsPanel({ projectId, table, onClose }: LabelsPanelProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex max-h-[min(34rem,65vh)] shrink-0 flex-col rounded-md border border-seam bg-panel"
    >
      <header className="flex items-start justify-between gap-3 border-b border-seam px-3.5 py-2.5">
        <div className="flex flex-col">
          <h2 id={titleId} className="text-title-card font-semibold">
            {t('explorer.names_title')}
          </h2>
          <p className="max-w-prose text-label text-muted text-pretty">
            {t('explorer.names_hint')}
          </p>
        </div>
        <IconButton label={t('explorer.names_close')} onClick={onClose}>
          <Icon name="close" />
        </IconButton>
      </header>
      <LabelsBody projectId={projectId} table={table} onClose={onClose} />
    </section>
  );
}
