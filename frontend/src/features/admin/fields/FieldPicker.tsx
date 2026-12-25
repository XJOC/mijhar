import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { Skeleton } from '../../../components/Skeleton';
import { plural, t, type MessageKey } from '../../../i18n';
import { displayName, tableLabel, type LabelIndex } from '../../builder/labels';
import { fill } from '../../dashboards/drill';
import { NamePair } from '../../explorer/NamePair';
import { readCatalog, type Choice, type TableInput } from './api';
import { action, ColumnList, row, SearchList } from './ColumnList';
import { ColumnNames } from './ColumnNames';
import { columnCount } from './decisions';
import { changeColumns, selectionIssue } from './fieldPicks';
import { useNames } from './names';

type Props = {
  projectId: number;
  value: TableInput[];
  onChange: (tables: TableInput[]) => void;
};

export function FieldPicker({ projectId, value, onChange }: Props) {
  const names = useNames(projectId);
  const catalog = useQuery({
    queryKey: ['fieldCatalog', projectId],
    queryFn: ({ signal }) => readCatalog(projectId, signal),
    gcTime: 0,
    retry: false,
  });
  if (catalog.isPending || catalog.isFetching) return <Skeleton />;
  if (catalog.isError) {
    return (
      <div role="alert" className="grid justify-items-start gap-2 text-control">
        <p>{t('fieldPicker.failed')}</p>
        <Button onClick={() => void catalog.refetch()}>{t('action.retry')}</Button>
      </div>
    );
  }
  if (!catalog.data.length && !value.length) return <p role="status" className="text-control">{t('fieldPicker.empty')}</p>;
  return <Picker key={projectId} catalog={catalog.data} names={names} value={value} onChange={onChange} />;
}

type PickerProps = Omit<Props, 'projectId'> & { catalog: Choice[]; names: LabelIndex };

function Picker({ catalog, names, value, onChange }: PickerProps) {
  const [name, setName] = useState<string | null>(null);
  const table = catalog.find((item) => item.name === name);
  const [error, setError] = useState<MessageKey | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // The button that opened the list now stands under it, so the keyboard goes on from the top of the list.
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  const issue = value.length ? selectionIssue(catalog, value) : null;
  const message = issue ?? error;
  const total = columnCount(value);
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
    <div className="grid min-w-0 gap-2 rounded-md bg-panel p-3 wrap-anywhere text-ink">
      {table && (
        <button className={`${action} -ms-2 flex items-center gap-1.5 justify-self-start`} type="button" onClick={() => open(null)}>
          <Icon name="chevronForward" size={16} className="ltr:rotate-180" />
          {t('fieldPicker.back')}
        </button>
      )}
      <h4 ref={heading} tabIndex={-1} className="text-control font-semibold outline-none">
        {table ? <bdi className="whitespace-pre-wrap"><NamePair name={displayName(tableLabel(names, table.name), table.name)} /></bdi> : t('fieldPicker.choose')}
      </h4>
      {message && <p role="alert" className="text-control text-down">{t(message)}</p>}
      {!issue && (table ? (
        <ColumnList table={table} names={names} selected={value.find((item) => item.name === table.name)?.columns ?? []} onPick={pick} />
      ) : (
        <Tables catalog={catalog} names={names} value={value} open={open} />
      ))}
      <div className="flex flex-wrap items-center gap-x-3 text-label text-ink-2">
        <p role="status">
          {total > 0 ? fill(t('fieldPicker.summary'), { columns: plural('desk.columns', total, String(total)) }) : t('fieldPicker.nothing')}
        </p>
        {value.length > 0 && (!table || issue) && (
          <button type="button" className={action} onClick={() => { open(null); onChange([]); }}>
            {t('fieldPicker.clear')}
          </button>
        )}
      </div>
    </div>
  );
}

function Tables({ catalog, names, value, open }: Omit<PickerProps, 'onChange'> & { open: (table: Choice) => void }) {
  const chosen = new Map(value.map((item) => [item.name, item]));
  // What is already chosen from stands first, so it is found again without a search.
  const tables = [...catalog.filter(({ name }) => chosen.has(name)), ...catalog.filter(({ name }) => !chosen.has(name))];
  return (
    <SearchList items={tables} label={t('fieldPicker.tables')} written={(table) => tableLabel(names, table.name)}>
      {(table) => {
        const picked = chosen.get(table.name);
        return (
          <button type="button" className={row} onClick={() => open(table)}>
            <span className="min-w-0 flex-1">
              <bdi className="whitespace-pre-wrap"><NamePair name={displayName(tableLabel(names, table.name), table.name)} /></bdi>
              {picked && <span className="block text-label text-accent-text"><ColumnNames names={names} table={picked} /></span>}
            </span>
            <Icon name="chevronForward" size={16} className="shrink-0 text-muted rtl:rotate-180" />
          </button>
        );
      }}
    </SearchList>
  );
}
