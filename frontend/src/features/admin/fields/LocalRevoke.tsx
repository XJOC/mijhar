import { useState } from 'react';

import { Button } from '../../../components/Button';
import { t } from '../../../i18n';
import { readSettings, revokeFields, type Role, type Settings, type TableInput } from './api';
import { actionClass, Removal, type Controls, type LocalProps } from './Removal';

type Grant = { projectId: number; revision: number; roleId: number; tables: (TableInput & { start: number })[] };

export async function loadGrant(projectId: number, settings: Settings, role: Role): Promise<Grant> {
  const current = await readSettings(projectId, role.id);
  const saved = current.roles.find((item) => item.id === role.id);
  if (current.state !== settings.state || current.revision !== settings.revision ||
      saved?.mode !== 'selected' || role.mode !== 'selected' || !saved.tables?.length) {
    throw new Error('Saved selection unavailable');
  }
  let offset = 0;
  const tables = saved.tables.map((table) => {
    const start = offset;
    offset += table.columns.length;
    return { ...table, start };
  });
  return { projectId, revision: current.revision, roleId: role.id, tables };
}

export function removalPlan(grant: Grant, selected: ReadonlySet<number>) {
  const { projectId, revision, roleId, tables } = grant;
  let remaining = 0;
  const remove: TableInput[] = [];
  for (const table of tables) {
    const columns = table.columns.filter((_, i) => selected.has(table.start + i));
    remaining += table.columns.length - columns.length;
    if (columns.length) remove.push({ name: table.name, columns });
  }
  const save = remove.length
    ? () => revokeFields(projectId, revision, roleId, remaining ? remove : 'all')
    : undefined;
  return { remaining, save };
}

export function LocalRevoke(props: LocalProps) {
  if (props.settings.state === 'legacy') return null;
  return (
    <Removal {...props} label={t('fieldRevoke.open')}>
      {(controls) => <RoleSelection {...props} {...controls} />}
    </Removal>
  );
}

function RoleSelection(props: LocalProps & Controls) {
  const [id, setId] = useState('');
  const roles = props.settings.roles.filter((role) => role.mode !== 'none');
  const role = roles.find((item) => String(item.id) === id);
  if (!roles.length) return <p>{t('fieldRevoke.empty')}</p>;
  return (
    <>
      <label className="grid min-w-0 gap-1">
        {t('fieldRevoke.role')}
        <select className="min-h-11 w-full min-w-0 rounded-md border border-seam-strong bg-panel px-2"
          value={id} onChange={(event) => setId(event.target.value)}>
          <option value="">{t('fieldRevoke.choose')}</option>
          {roles.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      {role && <GrantActions key={id} {...props} role={role} />}
    </>
  );
}

function GrantActions({ projectId, settings, role, load, confirm }: LocalProps & Controls & { role: Role }) {
  const [grant, setGrant] = useState<Grant>();
  return (
    <>
      <p><bdi className="font-medium">{role.name}</bdi> · {t('fieldRevoke.users')} {role.users}</p>
      {settings.state === 'suspended' && <p>{t('fieldRevoke.paused')}</p>}
      {role.mode === 'selected' && (
        <Button className={actionClass} aria-expanded={!!grant} onClick={() => {
          if (grant) setGrant(undefined);
          else load(async () => setGrant(await loadGrant(projectId, settings, role)));
        }}>
          {grant ? t('fieldRevoke.whole') : t('fieldRevoke.pick')}
        </Button>
      )}
      {grant ? <Columns grant={grant} confirm={confirm} /> : (
        <>
          <p>{t('fieldRevoke.loss')}</p>
          {role.mode === 'all' && <p>{t('fieldRevoke.content')}</p>}
          <p>{t('fieldRevoke.links')}</p>
          {confirm(t('fieldRevoke.confirmAll'), () => revokeFields(projectId, settings.revision, role.id, 'all'))}
        </>
      )}
    </>
  );
}

function Columns({ grant, confirm }: { grant: Grant; confirm: Controls['confirm'] }) {
  const [selected, setSelected] = useState(new Set<number>());
  const { remaining, save } = removalPlan(grant, selected);
  function toggle(index: number) {
    const next = new Set(selected);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    setSelected(next);
  }
  return (
    <>
      <p>{t('fieldRevoke.check')}</p>
      <div className="max-h-72 overflow-auto rounded-md border border-seam px-3">
        {grant.tables.map(({ name, columns, start }) => (
            <fieldset key={name} className="min-w-0 py-2">
              <legend className="max-w-full font-medium"><bdi>{name}</bdi></legend>
              {columns.map((column, i) => (
                <label key={column} className="flex min-h-11 cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={selected.has(start + i)} onChange={() => toggle(start + i)} />
                  <bdi>{column}</bdi>
                </label>
              ))}
            </fieldset>
        ))}
      </div>
      <p role="status">{t('fieldRevoke.removed')} {selected.size} · {t('fieldRevoke.kept')} {remaining}</p>
      {!remaining && <p>{t('fieldRevoke.loss')}</p>}
      {save && <p>{t('fieldRevoke.links')}</p>}
      {save && confirm(remaining ? t('fieldRevoke.confirmSome') : t('fieldRevoke.confirmAll'), save)}
    </>
  );
}
