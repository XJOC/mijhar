import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { Button } from '../../../components/Button';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { readSettings, type Decision, type Role, type Settings, type TableInput } from './api';
import { ColumnNames } from './ColumnNames';
import { verifiedTables } from './decisions';
import { FieldPicker } from './FieldPicker';
import { tableName, useNames } from './names';

/** The columns saved for a role, which only its own answer carries. Undefined while they are read, null when they cannot be. */
function useSavedTables(projectId: number, settings: Settings, role: Role, wanted: boolean) {
  const [tables, setTables] = useState<TableInput[] | null>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    const { signal } = controller;
    void readSettings(projectId, role.id, signal).then((detail) => {
      if (!signal.aborted) setTables(verifiedTables(settings, role, detail));
    }).catch(() => {
      if (!signal.aborted) setTables(null);
    });
    return () => controller.abort();
  }, [projectId, role, settings, attempt, wanted]);
  function retry() {
    setTables(undefined);
    setAttempt((value) => value + 1);
  }
  return { tables, retry };
}

/** The chosen columns in words, a line for each table. */
function Words({ projectId, tables }: { projectId: number; tables: readonly TableInput[] }) {
  const names = useNames(projectId);
  return (
    <dl className="grid gap-x-4 gap-y-1 text-label phone:grid-cols-[auto_minmax(0,1fr)]">
      {tables.map((table) => (
        <div key={table.name} className="contents max-phone:block">
          <dt className="font-medium wrap-anywhere"><bdi>{tableName(names, table.name)}</bdi></dt>
          <dd className="min-w-0 text-ink-2 wrap-anywhere"><ColumnNames names={names} table={table} /></dd>
        </div>
      ))}
    </dl>
  );
}

/** Brings what the columns show into sight before the list of them, under the page's bar when that one stays. */
function useWarningFirst(open: boolean) {
  const warning = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const note = warning.current;
    if (!open || !note) return;
    // The sticky workspace header wraps to two rows on narrow screens.
    const header = note.closest('main')?.parentElement?.querySelector(':scope > header');
    if (!header || getComputedStyle(header).position !== 'sticky') return;
    note.style.scrollMarginBlockStart = `${String(header.getBoundingClientRect().height)}px`;
    note.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [open]);
  return warning;
}

interface ChosenColumnsProps {
  projectId: number;
  settings: Settings;
  role: Role;
  decision: Decision | undefined;
  /** The review waits for the columns: the button that asks for them brings the focus here. */
  wanted: boolean;
  onChange: (decision: Decision) => void;
}

/** Which columns a role sees, and the way to choose them. The database is asked for its tables only once that is pressed. */
export function ChosenColumns({ projectId, settings, role, decision, wanted, onChange }: ChosenColumnsProps) {
  const [picking, setPicking] = useState(false);
  const warning = useWarningFirst(picking);
  const description = useId();
  const change = useRef<HTMLButtonElement>(null);
  const chosen = decision?.tables;
  const fromSaved = role.mode === 'selected' && chosen === undefined;
  const saved = useSavedTables(projectId, settings, role, fromSaved);
  const tables = fromSaved ? saved.tables : (chosen ?? []);
  const keeps = fromSaved && settings.state === 'suspended' && !picking && (tables?.length ?? 0) > 0;
  const choose = (next: TableInput[]) => onChange({ role_id: role.id, mode: 'selected', builder_only: true, tables: next });
  function keep() {
    choose(tables ?? []);
    // This button goes with its press, and the one beside it stays.
    change.current?.focus();
  }
  return (
    <div className="grid min-w-0 gap-3 text-control">
      <p id={description} ref={warning} className="text-pretty"><strong className="font-medium">{t('fieldRoles.exposure')}</strong></p>
      {tables === undefined && <Skeleton lines={1} />}
      {tables === null && (
        <div role="alert" className="grid justify-items-start gap-2">
          <p>{t('fieldRoles.failed')}</p>
          <Button onClick={saved.retry}>{t('action.retry')}</Button>
        </div>
      )}
      {tables && !picking && tables.length > 0 && <Words projectId={projectId} tables={tables} />}
      {tables && picking && <FieldPicker projectId={projectId} value={tables} onChange={choose} />}
      {tables && (
        <div className="flex flex-wrap gap-2">
          {/* A database that is opened again asks for each role anew, also for one that keeps its columns. */}
          {keeps && <Button data-wanted={wanted || undefined} onClick={keep}>{t('fieldRoles.keep')}</Button>}
          <Button ref={change} data-wanted={(wanted && !keeps) || undefined} aria-describedby={description} aria-expanded={picking} onClick={() => setPicking(!picking)}>
            {t(picking ? 'builder.done' : tables.length > 0 ? 'fieldRoles.change' : 'fieldRoles.pick')}
          </Button>
        </div>
      )}
    </div>
  );
}
