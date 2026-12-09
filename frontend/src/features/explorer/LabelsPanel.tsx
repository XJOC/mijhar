import { useId, useState, type FormEvent, type ReactNode } from 'react';

import { saveTableLabels } from '../../api/builder';
import type { SchemaTable } from '../../api/types';
import { Button, IconButton } from '../../components/Button';
import { ErrorState } from '../../components/ErrorState';
import { RequestError } from '../../components/form';
import { Icon } from '../../components/icons';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { buildLabelIndex } from '../builder/labels';
import { LabelField } from './LabelField';
import { draftToInput, initialDraft, isDirty, type LabelDraft } from './labelsForm';
import { labelsQueryKey, useLabels } from './labelsQuery';

const PHONE_BUTTON = 'max-phone:h-11';

interface PanelShellProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

function PanelShell({ title, onClose, children }: PanelShellProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex max-h-[min(26rem,55vh)] shrink-0 flex-col rounded-md border border-seam bg-panel max-phone:max-h-[60vh]"
    >
      <header className="flex items-start justify-between gap-3 border-b border-seam px-3.5 py-2.5">
        <div className="flex flex-col">
          <h2 id={titleId} className="text-title-card font-semibold">
            {title}
          </h2>
          <p className="text-label text-muted">{t('explorer.names_hint')}</p>
          <p className="text-label text-muted">{t('explorer.names_hint_limits')}</p>
        </div>
        <IconButton label={t('explorer.names_close')} onClick={onClose} className="max-phone:size-10">
          <Icon name="close" />
        </IconButton>
      </header>
      {children}
    </section>
  );
}

interface FieldsProps {
  table: SchemaTable;
  draft: LabelDraft;
  readOnly: boolean;
  onChange: (draft: LabelDraft) => void;
}

function LabelsFields({ table, draft, readOnly, onChange }: FieldsProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3.5 py-3">
      <section className="flex max-w-xl flex-col gap-2">
        <h3 className="text-label font-medium text-muted">{t('explorer.names_table')}</h3>
        <LabelField
          autoFocus
          original={table.name}
          value={draft.table}
          readOnly={readOnly}
          onChange={(value) => onChange({ ...draft, table: value })}
        />
      </section>
      {table.columns.length > 0 && (
        <section className="flex max-w-xl flex-col gap-2">
          <h3 className="text-label font-medium text-muted">{t('explorer.names_columns')}</h3>
          {table.columns.map(({ name }) => (
            <LabelField
              key={name}
              original={name}
              value={draft.columns[name] ?? ''}
              readOnly={readOnly}
              onChange={(value) => onChange({ ...draft, columns: { ...draft.columns, [name]: value } })}
            />
          ))}
        </section>
      )}
    </div>
  );
}

interface FormProps {
  projectId: number;
  table: SchemaTable;
  start: LabelDraft;
  onClose: () => void;
  onSaved: () => void;
}

function LabelsForm({ projectId, table, start, onClose, onSaved }: FormProps) {
  const [draft, setDraft] = useState(start);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const columnNames = table.columns.map((column) => column.name);
  const dirty = isDirty(draft, start, columnNames);
  const save = useAdminMutation(
    () => saveTableLabels(projectId, table.name, draftToInput(draft, columnNames)),
    [labelsQueryKey(projectId)],
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!save.isPending && dirty) {
      save.mutate(undefined, { onSuccess: onSaved });
    }
  }

  // Names typed for thirty columns are not thrown away by one stray click.
  const leave = () => (dirty && !confirmingDiscard ? setConfirmingDiscard(true) : onClose());

  return (
    <PanelShell title={t('explorer.names_title')} onClose={leave}>
      <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        <LabelsFields table={table} draft={draft} readOnly={save.isPending} onChange={setDraft} />
        <footer className="flex flex-wrap items-center gap-3 border-t border-seam px-3.5 py-2.5">
          {confirmingDiscard ? (
            <>
              <span role="alert" className="text-control">
                {t('explorer.names_discard')}
              </span>
              <Button variant="danger" onClick={onClose} className={PHONE_BUTTON}>
                {t('explorer.names_discard_yes')}
              </Button>
              <Button onClick={() => setConfirmingDiscard(false)} className={PHONE_BUTTON}>
                {t('explorer.names_keep_editing')}
              </Button>
            </>
          ) : (
            <>
              <Button type="submit" variant="primary" disabled={save.isPending || !dirty} className={PHONE_BUTTON}>
                {save.isPending ? t('form.saving') : t('explorer.names_save')}
              </Button>
              <Button onClick={leave} disabled={save.isPending} className={PHONE_BUTTON}>
                {t('action.cancel')}
              </Button>
              <RequestError error={save.error} />
            </>
          )}
        </footer>
      </form>
    </PanelShell>
  );
}

interface PanelProps {
  projectId: number;
  table: SchemaTable;
  onClose: () => void;
  onSaved: () => void;
}

/**
 * The admin's form for the names of one table and its columns, open in the page
 * above the rows. One save replaces them all. It waits for the saved names
 * before showing any field, because saving a form that started empty would
 * erase the names it never saw.
 */
export function LabelsPanel({ projectId, table, onClose, onSaved }: PanelProps) {
  const labels = useLabels(projectId);
  if (labels.isPending || labels.isError) {
    return (
      <PanelShell title={t('explorer.names_title')} onClose={onClose}>
        <div className="px-3.5 py-3">
          {labels.isPending ? (
            <Skeleton lines={5} />
          ) : (
            <ErrorState error={labels.error} onRetry={() => void labels.refetch()} />
          )}
        </div>
      </PanelShell>
    );
  }
  const columnNames = table.columns.map((column) => column.name);
  const start = initialDraft(buildLabelIndex(labels.data, { tables: [table] }), table.name, columnNames);
  return <LabelsForm projectId={projectId} table={table} start={start} onClose={onClose} onSaved={onSaved} />;
}
