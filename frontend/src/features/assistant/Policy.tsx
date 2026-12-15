import { useMutation, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import type { SchemaTable, WrittenRole } from '../../api/types';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Checkbox, Field, RequestError } from '../../components/form';
import { Skeleton } from '../../components/Skeleton';
import { t, type MessageKey } from '../../i18n';
import { pathTo } from '../admin/roles/folderIndex';
import { accessMap, grantsOf } from '../admin/roles/grants';
import { roleLabel } from '../admin/roles/roleName';
import type { RoleData } from '../admin/roles/useRoleData';
import { useSchema } from '../explorer/schema';
import { readPolicy, savePolicy, type Policy } from './api';
import { Fields, PolicySelect } from './Fields';
import { canShare } from './policyFields';

type Props = { data: RoleData; role: WrittenRole; close: () => void };

function destinations({ index, databases }: RoleData, role: WrittenRole) {
  const grants = grantsOf(role);
  const access = accessMap(index, grants.folders);
  return {
    sources: databases.filter(db => db.is_active &&
      (role.is_admin || (grants.databases.has(db.id) && !grants.builderOnly.has(db.id)))),
    folders: index.ids.filter(id => role.is_admin || access.get(id)?.level === 'build')
      .map(id => ({ id, name: pathTo(index, id).map(n => n.name).join(' / ') })),
  };
}

export function PolicyEditor({ role, data, initial, close }: Props & { initial: Policy | null }) {
  const { folders, sources } = useMemo(() => destinations(data, role), [data, role]);
  const [draft, setDraft] = useState<Policy>(() => initial ?? {
    project_id: sources.length === 1 ? sources[0]?.id ?? 0 : 0,
    folder_id: folders.length === 1 ? folders[0]?.id ?? 0 : 0,
    table: '', fields: [],
  });
  const [approved, setApproved] = useState(false);
  const save = useMutation({ mutationFn: (p: Policy | null) => savePolicy(role.id, p), onSuccess: close, gcTime: 0 });
  const source = sources.find(db => db.id === draft.project_id);
  const folder = folders.find(f => f.id === draft.folder_id);
  const canRead = source !== undefined && folders.length > 0;
  const schema = useSchema(draft.project_id, canRead);
  const tables = canRead && !schema.isError ? schema.data?.tables : undefined;
  const table = !draft.table && tables?.length === 1 ? tables[0] : tables?.find(t => t.name === draft.table);
  const policy = table ? { ...draft, table: table.name } : draft;
  const ready = table && folder && canShare(table, policy.fields);
  function change(update: Partial<Policy>) {
    setDraft({ ...policy, ...update });
    setApproved(false);
    save.reset();
  }
  const busy = save.isPending;
  function submit() {
    if (ready && approved && !busy) save.mutate(policy);
  }
  return (
    <Dialog title={`${t('assistant.policy')} · ${roleLabel(role)}`} busy={busy} onClose={close} onSubmit={submit}
      actions={<>
        {initial && <Button disabled={busy} variant="danger" onClick={() => save.mutate(null)}>{t('assistant.disable')}</Button>}
        <Button disabled={busy} onClick={close}>{t('action.cancel')}</Button>
        <Button type="submit" variant="primary" disabled={!ready || !approved || busy}>{t('action.save')}</Button>
      </>}>
      <fieldset disabled={busy} className="grid min-w-0 grid-cols-1 gap-2.5">
        <p className="text-control text-ink-2">{t(initial ? 'assistant.enabled' : 'assistant.disabled')}</p>
        {sources.length === 0 ? <p className="text-control">{t('assistant.no_sql')}</p> :
          <Destination label={t('editor.database')} options={sources} selected={source}
            error={policy.project_id && !source ? 'assistant.lost_sql' : undefined}
            onChange={project_id => change({ project_id, table: '', fields: [] })} />}
        {folders.length === 0 ? <p className="text-control">{t('assistant.no_build')}</p> :
          <Destination label={t('assistant.folder')} options={folders} selected={folder}
            error={policy.folder_id && !folder ? 'assistant.lost_build' : undefined}
            onChange={folder_id => change({ folder_id })} />}
        {canRead && schema.isPending && <Skeleton lines={2} />}
        {canRead && schema.isError && <><RequestError error={schema.error} /><Button onClick={() => void schema.refetch()}>{t('action.retry')}</Button></>}
        {tables && <TableChoice tables={tables} table={table} missing={!!draft.table && !table}
          onChange={name => change({ table: name, fields: [] })} />}
        {table && <Fields key={JSON.stringify([policy.project_id, table.name])} table={table} fields={policy.fields}
          onChange={fields => change({ fields })} />}
        {ready && <Checkbox label={t('assistant.confirm_policy')} checked={approved} onChange={setApproved} />}
        <RequestError error={save.error} />
      </fieldset>
    </Dialog>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-2 text-label">
      <span className="shrink-0 text-muted">{label}</span>
      <bdi className="break-all font-medium">{value}</bdi>
    </div>
  );
}

type Option = { id: number; name: string };

function Destination({ label, options, selected, error, onChange }: {
  label: string; options: Option[]; selected: Option | undefined;
  error: MessageKey | undefined; onChange: (id: number) => void;
}) {
  if (selected && options.length === 1) return <Summary label={label} value={selected.name} />;
  const describe = (option: Option) => `${option.name} · #${option.id}`;
  return (
    <Field label={label} error={error}>{props => (
      <PolicySelect {...props} value={selected?.id ?? 0} display={selected ? describe(selected) : t('assistant.pick')}
        onChange={e => onChange(Number(e.target.value))}>
        <option disabled value={0}>{t('assistant.pick')}</option>
        {options.map(item => <option key={item.id} value={item.id}>{describe(item)}</option>)}
      </PolicySelect>
    )}</Field>
  );
}

function TableChoice({ tables, table, missing, onChange }: {
  tables: SchemaTable[]; table: SchemaTable | undefined; missing: boolean; onChange: (name: string) => void;
}) {
  const label = t('assistant.table');
  if (table && tables.length === 1) return <Summary label={label} value={table.name} />;
  const placeholder = t(tables.length ? 'assistant.pick' : 'assistant.empty');
  return (
    <Field label={label} error={missing ? 'assistant.missing_table' : undefined}>{props => (
      <PolicySelect {...props} value={table?.name ?? ''} display={table?.name ?? placeholder}
        disabled={!tables.length} onChange={e => onChange(e.target.value)}>
        <option disabled value="">{placeholder}</option>
        {tables.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
      </PolicySelect>
    )}</Field>
  );
}

function LoadPolicy({ role, data, close }: Props) {
  const query = useQuery({ queryKey: ['assistant-policy', role.id], queryFn: () => readPolicy(role.id), gcTime: 0, staleTime: 0 });
  if (query.data !== undefined && !query.isFetching && !query.isError) {
    return <PolicyEditor data={data} role={role} initial={query.data} close={close} />;
  }
  return (
    <Dialog title={t('assistant.policy')} onClose={close} onSubmit={close} actions={<Button onClick={close}>{t('action.close')}</Button>}>
      {query.isError ? <><RequestError error={query.error} /><Button onClick={() => void query.refetch()}>{t('action.retry')}</Button></> :
        <Skeleton lines={3} />}
    </Dialog>
  );
}

export function AssistantPolicy({ data, role }: Omit<Props, 'close'>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={`${t('assistant.policy')} · ${roleLabel(role)}`}
        className="relative z-1 mt-1 rounded-sm text-start text-label font-medium text-accent hover:underline max-phone:min-h-control"
        onClick={() => setOpen(true)}>
        {t('assistant.policy')}
      </button>
      {open && <LoadPolicy role={role} data={data} close={() => setOpen(false)} />}
    </>
  );
}
