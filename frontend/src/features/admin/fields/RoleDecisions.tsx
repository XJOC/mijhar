import { useState } from 'react';

import { plural, t } from '../../../i18n';
import type { Decision, Role, Settings } from './api';
import { complete, fixed } from './decisions';
import { RoleChoice } from './RoleChoice';

export { makeDraft } from './decisions';

type Props = {
  projectId: number;
  settings: Settings;
  changes: ReadonlyMap<number, Decision>;
  onChange: (decision: Decision) => void;
};

function summary(value: Role | Decision) {
  if (value.mode === 'none') return t('fieldRoles.none');
  if (value.mode === 'all') return value.builder_only === false ? t('fieldRoles.withSql') : t('fieldRoles.builder');
  const count = value.tables?.reduce((sum, table) => sum + table.columns.length, 0);
  return count ? `${t('fieldRoles.columns')} ${String(count)}` : t('fieldRoles.selected');
}

function firstMissing({ settings, changes }: Props) {
  const { state, roles } = settings;
  return roles.find(role => !fixed(state, role) && (state !== 'protected' || changes.has(role.id)) &&
    !complete(state, role, changes.get(role.id)))?.id;
}

export function RoleDecisions(props: Props) {
  const { projectId, settings } = props;
  return <RoleList key={`${String(projectId)}-${String(settings.revision)}-${settings.state}`} {...props} />;
}

function RoleList(props: Props) {
  const { settings, projectId, changes, onChange } = props;
  const { roles, state } = settings;
  const [open, setOpen] = useState(() => firstMissing(props));
  if (!roles.length) return <p>{t('fieldRoles.empty')}</p>;
  return (
    <section className="min-w-0 text-body text-ink [overflow-wrap:anywhere]">
      <h2 className="mb-2 font-semibold">{t(`fieldRoles.${state}`)}</h2>
      <ul className="divide-y divide-grid rounded-lg border border-grid bg-panel">
        {roles.map(role => {
          const decision = changes.get(role.id);
          const locked = fixed(state, role);
          const expanded = open === role.id && !locked;
          const pending = !locked && (state !== 'protected' || decision) && !complete(state, role, decision);
          const label = (
            <>
              <span className="flex flex-wrap items-baseline gap-x-3">
                <bdi className="font-semibold">{role.name}</bdi>
                <span className="text-ink-2">{plural('roles.people', role.users, String(role.users))}</span>
              </span>
              <span className="text-ink-2">{t('fieldRoles.saved')} {summary(role)}</span>
              {!locked && (
                <span className="font-medium text-accent-text">
                  {pending ? t('fieldRoles.required') : decision ? `${t('fieldRoles.draft')} ${summary(decision)}`
                    : t('fieldRoles.edit')}
                </span>
              )}
            </>
          );
          const row = 'flex min-h-11 w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-3 text-start';
          return (
            <li key={role.id}>
              {locked ? <div className={row}>{label}</div> : (
                <button type="button" aria-expanded={expanded} className={`${row} hover:bg-panel-2`}
                  onClick={() => setOpen(expanded ? undefined : role.id)}>
                  {label}
                </button>
              )}
              {expanded && <RoleChoice projectId={projectId} settings={settings} role={role}
                decision={decision} onChange={onChange} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
