import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { Skeleton } from '../../../components/Skeleton';
import { t, type MessageKey } from '../../../i18n';
import { readCatalog, type Choice, type TableInput } from './api';
import { action, ColumnList, row, SearchList } from './ColumnList';
import { changeColumns, selectionIssue } from './fieldPicks';

type Props = {
  projectId: number;
  value: TableInput[];
  onChange: (tables: TableInput[]) => void;
};

export function FieldPicker({ projectId, value, onChange }: Props) {
  const catalog = useQuery({
    queryKey: ['fieldCatalog', projectId],
    queryFn: ({ signal }) => readCatalog(projectId, signal),
    gcTime: 0,
    retry: false,
  });
  if (catalog.isPending || catalog.isFetching) return <Skeleton />;
  if (catalog.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-body">
        {t('fieldPicker.failed')}
        <button className={action} type="button" onClick={() => void catalog.refetch()}>
          {t('action.retry')}
        </button>
      </div>
    );
  }
  if (!catalog.data.length && !value.length) return <p role="status">{t('fieldPicker.empty')}</p>;
  return <Picker key={projectId} catalog={catalog.data} value={value} onChange={onChange} />;
}

type PickerProps = Omit<Props, 'projectId'> & { catalog: Choice[] };

function Picker({ catalog, value, onChange }: PickerProps) {
  const [name, setName] = useState<string | null>(null);
  const table = catalog.find((item) => item.name === name);
  const [error, setError] = useState<MessageKey | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const issue = value.length ? selectionIssue(catalog, value) : null;
  const message = issue ?? error;
  const total = value.reduce((sum, item) => sum + item.columns.length, 0);
  function open(next: Choice | null) {
    setError(null);
    setName(next?.name ?? null);
    heading.current?.focus();
  }
  function pick(columns: string[]) {
    if (!table) return;
    const result = changeColumns(catalog, value, table.name, columns);
    if (typeof result === 'string') {
      setError(result);
      return;
    }
    setError(null);
    onChange(result);
  }
  return (
    <div className="grid min-w-0 gap-2 text-body wrap-anywhere text-ink">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status">
          {t('fieldPicker.summary').replace('{tables}', String(value.length)).replace('{columns}', String(total))}
        </p>
        {value.length > 0 && (!table || issue) && (
          <button type="button" className={action} onClick={() => { open(null); onChange([]); }}>
            {t('fieldPicker.clear')}
          </button>
        )}
      </div>
      {table && (
        <button className={action + ' justify-self-start'} type="button" onClick={() => open(null)}>
          {t('fieldPicker.back')}
        </button>
      )}
      <h4 ref={heading} tabIndex={-1} className="font-semibold">
        {table ? <bdi className="whitespace-pre-wrap">{table.name}</bdi> : t('fieldPicker.choose')}
      </h4>
      {message && <p role="alert" className="text-down">{t(message)}</p>}
      {!issue && (table ? (
        <ColumnList table={table} selected={value.find((item) => item.name === table.name)?.columns ?? []} onPick={pick} />
      ) : (
        <Tables catalog={catalog} value={value} open={open} />
      ))}
    </div>
  );
}

function Tables({ catalog, value, open }: Omit<PickerProps, 'onChange'> & { open: (table: Choice) => void }) {
  const counts = new Map(value.map((item) => [item.name, item.columns.length]));
  return (
    <SearchList items={catalog} label={t('fieldPicker.tables')}>
      {(table) => (
        <button type="button" className={row + ' flex-wrap justify-between'} onClick={() => open(table)}>
          <bdi className="min-w-0 whitespace-pre-wrap">{table.name}</bdi>
          {counts.has(table.name) && (
            <span className="text-accent-text">{t('fieldPicker.selected').replace('{count}', String(counts.get(table.name)))}</span>
          )}
        </button>
      )}
    </SearchList>
  );
}
