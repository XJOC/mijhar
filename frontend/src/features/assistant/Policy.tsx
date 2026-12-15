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
  const { folders, sources } = destinations(data, role);
  const [policy, setPolicy] = useState<Policy>(() => initial ?? {
    project_id: sources.length === 1 ? sources[0]?.id ?? 0 : 0,
    folder_id: folders.length === 1 ? folders[0] ?? 0 : 0,
    table: '', fields: [],
  });
  const [approved, setApproved] = useState(false);
  const save = useMutation({ mutationFn: (p: Policy | null) => savePolicy(role.id, p), onSuccess: close, gcTime: 0 });
  const source = sources.find(db => db.id === policy.project_id);
  const schema = useSchema(policy.project_id, source !== undefined && folders.length > 0);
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
        {source && folders.length > 0 && schema.isPending && <Skeleton lines={2} />}
        {schema.isError && <><RequestError error={schema.error} /><Button onClick={() => void schema.refetch()}>{t('action.retry')}</Button></>}
        {source && folders.length > 0 && schema.data && <Field label={t('assistant.table')}>{props => (
          <select {...props} className={inputClass} value={policy.table} onChange={e => change({ table: e.target.value, fields: [] })}>
            <option value="">{t(schema.data.tables.length ? 'assistant.pick' : 'assistant.empty')}</option>
            {schema.data.tables.map(t => <option key={t.name} value={t.name}>{t.name}</option>)}
          </select>)}</Field>}
        {table && source && folders.length > 0 && <Fields table={table} fields={policy.fields} onChange={fields => change({ fields })} />}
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
