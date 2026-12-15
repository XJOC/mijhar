import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import type { WrittenRole } from '../../api/types';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Checkbox, Field, inputClass, RequestError } from '../../components/form';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { pathTo } from '../admin/roles/folderIndex';
import { accessMap, grantsOf } from '../admin/roles/grants';
import { roleLabel } from '../admin/roles/roleName';
import type { RoleData } from '../admin/roles/useRoleData';
import { useSchema } from '../explorer/schema';
import { metric, readPolicy, savePolicy, validName, type Policy } from './api';
import { Fields } from './Fields';

type Props = { data: RoleData; role: WrittenRole; close: () => void };

function destinations({ index, databases }: RoleData, role: WrittenRole) {
  const grants = grantsOf(role);
  const access = accessMap(index, grants.folders);
  return {
    sources: databases.filter(db => db.is_active &&
      (role.is_admin || (grants.databases.has(db.id) && !grants.builderOnly.has(db.id)))),
    folders: index.ids.filter(id => role.is_admin || access.get(id)?.level === 'build'),
  };
}

function Editor({ role, data, initial, close }: Props & { initial: Policy | null }) {
  const [policy, setPolicy] = useState<Policy>(initial ?? { project_id: 0, folder_id: 0, table: '', fields: [] });
  const [approved, setApproved] = useState(false);
  const { folders, sources } = destinations(data, role);
  const save = useMutation({ mutationFn: (p: Policy | null) => savePolicy(role.id, p), onSuccess: close, gcTime: 0 });
  const source = sources.find(db => db.id === policy.project_id);
  const schema = useSchema(policy.project_id, source !== undefined);
  const table = schema.data?.tables.find(t => t.name === policy.table);
  const labels = policy.fields.map(f => f.label.toLowerCase());
  const ready = source !== undefined && folders.includes(policy.folder_id) && table && !schema.isError &&
    policy.fields.some(metric) && new Set(labels).size === labels.length &&
    policy.fields.every(f => validName(f.label) && table.columns.some(c => c.name === f.column));
  function change(update: Partial<Policy>) {
    setPolicy({ ...policy, ...update });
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
      <fieldset disabled={busy} className="grid min-w-0 gap-2.5">
        <p className="text-control text-ink-2">{t(initial ? 'assistant.enabled' : 'assistant.disabled')}</p>
        {sources.length === 0 || folders.length === 0 ? <p>{t('assistant.grants')}</p> :
          <Destinations data={data} folders={folders} sources={sources} policy={policy} change={change} />}
        {source && schema.isPending && <Skeleton lines={2} />}
        {schema.isError && <><RequestError error={schema.error} /><Button onClick={() => void schema.refetch()}>{t('action.retry')}</Button></>}
        {source && schema.data && <Field label={t('assistant.table')}>{props => (
          <select {...props} className={inputClass} value={policy.table} onChange={e => change({ table: e.target.value, fields: [] })}>
            <option value="">{t(schema.data.tables.length ? 'assistant.pick' : 'assistant.empty')}</option>
            {schema.data.tables.map(t => <option key={t.name} value={t.name}>{t.name}</option>)}
          </select>)}</Field>}
        {table && <Fields table={table} fields={policy.fields} onChange={fields => change({ fields })} />}
        {ready && <Checkbox label={t('assistant.confirm_policy')} checked={approved} onChange={setApproved} />}
        <RequestError error={save.error} />
      </fieldset>
    </Dialog>
  );
}

function Destinations({ data, folders, sources, policy, change }: ReturnType<typeof destinations> & {
  data: RoleData; policy: Policy; change: (update: Partial<Policy>) => void;
}) {
  return (
    <>
      <Field label={t('editor.database')}>{props => (
        <select {...props} className={inputClass} value={policy.project_id}
          onChange={e => change({ project_id: Number(e.target.value), table: '', fields: [] })}>
          <option value={0}>{t('assistant.pick')}</option>
          {sources.map(db => <option key={db.id} value={db.id}>{db.name} · #{db.id}</option>)}
        </select>)}</Field>
      <Field label={t('assistant.folder')}>{props => (
        <select {...props} className={inputClass} value={policy.folder_id}
          onChange={e => change({ folder_id: Number(e.target.value) })}>
          <option value={0}>{t('assistant.pick')}</option>
          {folders.map(id => <option key={id} value={id}>{pathTo(data.index, id).map(n => n.name).join(' / ')} · #{id}</option>)}
        </select>)}</Field>
    </>
  );
}

function LoadPolicy({ role, data, close }: Props) {
  const query = useQuery({ queryKey: ['assistant-policy', role.id], queryFn: () => readPolicy(role.id), gcTime: 0, staleTime: 0 });
  if (query.data !== undefined && !query.isFetching && !query.isError) {
    return <Editor data={data} role={role} initial={query.data} close={close} />;
  }
  return (
    <Dialog title={t('assistant.policy')} onClose={close} onSubmit={close} actions={<Button onClick={close}>{t('action.close')}</Button>}>
      {query.isError ? <><RequestError error={query.error} /><Button onClick={() => void query.refetch()}>{t('action.retry')}</Button></> :
        <Skeleton lines={3} />}
    </Dialog>
  );
}

export function AssistantPolicy({ data }: { data: RoleData }) {
  const [id, setId] = useState(0);
  const [open, setOpen] = useState(false);
  const role = data.roles.find(r => r.id === id);
  return (
    <section className="mt-4 grid gap-2 rounded-md border border-seam bg-panel p-4">
      <h3 className="text-control font-semibold">{t('assistant.policy')}</h3>
      <p className="text-label text-ink-2">{t('assistant.policy_hint')}</p>
      <div className="flex items-center gap-2 max-phone:flex-col max-phone:items-stretch">
        <select className={`${inputClass} phone:max-w-80`} aria-label={t('assistant.role')} value={id} onChange={e => setId(Number(e.target.value))}>
          <option value={0}>{t('assistant.role')}</option>
          {data.roles.map(r => <option key={r.id} value={r.id}>{roleLabel(r)}</option>)}
        </select>
        <Button disabled={!role} onClick={() => setOpen(true)}>{t('assistant.manage')}</Button>
      </div>
      {open && role && <LoadPolicy role={role} data={data} close={() => setOpen(false)} />}
    </section>
  );
}
