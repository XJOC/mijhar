import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { quotedList } from '../roles/sentence';
import type { Decision, Settings } from './api';
import { fixed, missing, unchanged } from './decisions';
import { LocalRevoke } from './LocalRevoke';
import { RoleChoice } from './RoleChoice';
import { RoleRow } from './RoleRow';

export type Changes = ReadonlyMap<number, Decision>;

/** The roles that still wait for a choice, in the order they are listed. */
export function waiting({ state, roles }: Settings, changes: Changes) {
  return roles.filter((role) => missing(state, role, changes.get(role.id)) !== null);
}

interface RoleDecisionsProps {
  projectId: number;
  settings: Settings;
  changes: Changes;
  /** The one role whose choices are open. */
  open: number | undefined;
  onOpen: (id: number | undefined) => void;
  onChange: (decision: Decision) => void;
  /** Takes back what was chosen for a role, which then stays as it is saved. */
  onKeep: (id: number) => void;
  onSaved: () => void;
}

/** Every role with what it sees of the database, a line each, one open at a time. */
export function RoleDecisions({ projectId, settings, changes, open, onOpen, onChange, onKeep, onSaved }: RoleDecisionsProps) {
  const { state, roles } = settings;
  const outside = roles.filter((role) => fixed(state, role));
  const listed = roles.filter((role) => !fixed(state, role));
  return (
    <>
      {listed.length > 0 && (
        <ul aria-label={t('admin.roles')} className="divide-y divide-grid">
          {listed.map((role) => (
            <RoleRow
              key={role.id} state={state} role={role} decision={changes.get(role.id)}
              open={open === role.id} onToggle={() => onOpen(open === role.id ? undefined : role.id)}
            >
              <RoleChoice
                projectId={projectId} settings={settings} role={role} decision={changes.get(role.id)}
                onKeep={() => onKeep(role.id)}
                // In a protected database only what differs is sent, so going back to what is saved is no change.
                onChange={(next) => state === 'protected' && unchanged(role, next) ? onKeep(role.id) : onChange(next)}
              />
              <LocalRevoke projectId={projectId} settings={settings} role={role} onSaved={onSaved} />
            </RoleRow>
          ))}
        </ul>
      )}
      {outside.length > 0 && (
        <p className={`px-5 py-3 text-label text-muted text-pretty max-phone:px-4 ${listed.length > 0 ? 'border-t border-grid' : ''}`}>
          {fill(t('fieldRoles.outside'), { names: quotedList(outside.map((role) => role.name)) })}
        </p>
      )}
    </>
  );
}
