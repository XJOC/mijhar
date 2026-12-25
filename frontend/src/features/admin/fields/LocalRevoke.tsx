import { useState } from 'react';

import { Button } from '../../../components/Button';
import { t } from '../../../i18n';
import { columnLabel, displayName, tableLabel } from '../../builder/labels';
import { NamePair } from '../../explorer/NamePair';
import { readSettings, revokeFields, type Role, type Settings, type TableInput } from './api';
import { useNames } from './names';
import { Removal, WRAPS, type Controls, type LocalProps } from './Removal';
import { Tick } from './Tick';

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

/** Takes a role's permission away at once: no preview, and no need for the database to answer. */
export function LocalRevoke({ role, ...props }: LocalProps & { role: Role }) {
  if (props.settings.state === 'legacy' || role.mode === 'none') return null;
  return (
    <div className="mx-5 border-t border-grid py-2.5 max-phone:mx-4">
      <Removal {...props} label={t('fieldRevoke.open')} hint={t('fieldRevoke.open_hint')} row>
        {(controls) => <GrantActions {...props} {...controls} role={role} />}
      </Removal>
    </div>
  );
}

function GrantActions({ projectId, settings, role, load, confirm }: LocalProps & Controls & { role: Role }) {
  /** The saved columns, once only some of them are to go. */
  const [grant, setGrant] = useState<Grant>();
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set<number>());
  const plan = grant && removalPlan(grant, selected);
  function pick() {
    if (grant) setGrant(undefined);
    else {
      load(async () => {
        setSelected(new Set<number>());
        setGrant(await loadGrant(projectId, settings, role));
      });
    }
  }
  return (
    <>
      {settings.state === 'suspended' && <p className="text-pretty">{t('fieldRevoke.paused')}</p>}
      {grant && plan && <Columns projectId={projectId} grant={grant} selected={selected} remaining={plan.remaining} onChange={setSelected} />}
      {(!plan || plan.remaining === 0) && <p className="text-pretty">{t('fieldRevoke.loss')} {role.mode === 'all' && t('fieldRevoke.content')}</p>}
      {(!plan || plan.save) && <p className="text-pretty">{t('fieldRevoke.links')}</p>}
      {!plan && confirm(t('fieldRevoke.confirmAll'), () => revokeFields(projectId, settings.revision, role.id, 'all'))}
      {plan?.save && confirm(t(plan.remaining ? 'fieldRevoke.confirmSome' : 'fieldRevoke.confirmAll'), plan.save)}
      {role.mode === 'selected' && (
        <Button className={WRAPS} aria-expanded={grant !== undefined} onClick={pick}>{t(grant ? 'fieldRevoke.whole' : 'fieldRevoke.pick')}</Button>
      )}
    </>
  );
}

interface ColumnsProps {
  projectId: number;
  grant: Grant;
  selected: ReadonlySet<number>;
  /** How many stay. */
  remaining: number;
  onChange: (selected: ReadonlySet<number>) => void;
}

/** The saved columns, each to be ticked when it is to go. */
function Columns({ projectId, grant, selected, remaining, onChange }: ColumnsProps) {
  const names = useNames(projectId);
  function toggle(index: number) {
    const next = new Set(selected);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    onChange(next);
  }
  return (
    <>
      <p className="text-pretty">{t('fieldRevoke.check')}</p>
      <div className="max-h-72 w-full overflow-auto rounded-md border border-seam px-3 pt-2">
        {grant.tables.map(({ name, columns, start }) => (
          <fieldset key={name} className="min-w-0 py-2">
            <legend className="max-w-full font-medium"><bdi><NamePair name={displayName(tableLabel(names, name), name)} /></bdi></legend>
            {columns.map((column, i) => (
              <Tick key={column} removes checked={selected.has(start + i)} onChange={() => toggle(start + i)}>
                <bdi><NamePair name={displayName(columnLabel(names, name, column), column)} /></bdi>
              </Tick>
            ))}
          </fieldset>
        ))}
      </div>
      <p role="status">{t('fieldRevoke.removed')} {selected.size} · {t('fieldRevoke.kept')} {remaining}</p>
    </>
  );
}
