import { useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { ApiError, apiSend } from '../../../api/client';
import { errorMessage } from '../../../api/errors';
import type { RoleInput, WrittenRole } from '../../../api/types';
import { Icon } from '../../../components/icons';
import { plural, t } from '../../../i18n';
import { adminKeys, useAdminMutation } from '../adminQueries';
import { FolderSheet } from './FolderSheet';
import { accessMap, grantsOf, roleInput, sameGrants } from './grants';
import { LeaveDialog } from './LeaveDialog';
import { lossesOf, lossSentence } from './losses';
import { isProtected } from './ProtectedDatabase';
import { RoleHeader, SaveButtons } from './RoleHeader';
import { RoleLines } from './RoleLines';
import { RoleTrail } from './RoleTrail';
import { nameError } from './roleName';
import { SentenceStrip } from './SentenceStrip';
import { SideColumn } from './SideColumn';
import { StickyHead } from './StickyHead';
import { useLeaveGuard } from './useLeaveGuard';
import type { RoleData } from './useRoleData';
import { useRoleDraft } from './useRoleDraft';

type Notice = 'saved' | 'unchanged' | 'cancelled';

function NoticeText({ notice, holders }: { notice: Notice; holders: number }) {
  if (notice === 'unchanged') {
    return t('roles.nothing_changed');
  }
  if (notice === 'cancelled') {
    return t('roles.cancelled');
  }
  if (holders > 0) {
    return plural('roles.saved_applies', holders, String(holders));
  }
  return (
    <span>
      {t('roles.saved_unused')}{' '}
      <Link to="/settings/people" className="text-accent-text">
        {t('roles.people_page')}
      </Link>
      .
    </span>
  );
}

export function focusResult(result: Pick<HTMLElement, 'focus' | 'scrollIntoView' | 'matches'> | null) {
  if (result === null || result.matches(':focus')) return;
  result.focus({ preventScroll: true });
  result.scrollIntoView({ block: 'center', inline: 'nearest' });
}

export function SaveResult({ notice, error, holders, stale }: { notice: Notice | null; error: unknown; holders: number; stale: boolean }) {
  const id = useId();
  if (!stale && error === null && notice === null) return null;
  const failed = stale || error !== null;
  // Focus announces the result, so a live region here would read it twice.
  return (
    <div
      key={stale ? 'conflict' : failed ? 'error' : notice}
      ref={focusResult}
      role="group"
      aria-labelledby={id}
      tabIndex={-1}
      className={`mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-sm text-control focus:outline-2 focus:outline-offset-2 focus:outline-accent ${failed ? 'text-down' : 'text-up'}`}
    >
      <Icon name={failed ? 'warn' : 'check'} size={16} />
      <span id={id} className="min-w-0 flex-[1_1_min(240px,75%)]">
        {stale ? t('fieldRow.conflict') : error !== null ? errorMessage(error) : notice !== null && <NoticeText notice={notice} holders={holders} />}
      </span>
      {stale && (
        <button type="button" className="min-h-11 font-medium text-accent-text underline" onClick={() => window.location.reload()}>
          {t('fieldRow.reload')}
        </button>
      )}
    </div>
  );
}

/** The draft, the save and what stands between them and leaving. */
function useRoleSave(data: RoleData, role: WrittenRole | undefined) {
  const navigate = useNavigate();
  const arrived = (useLocation().state as { saved?: boolean } | null)?.saved === true;
  const draft = useRoleDraft(data.index, role);
  const [notice, setNotice] = useState<Notice | null>(arrived ? 'saved' : null);
  const nameInput = useRef<HTMLInputElement>(null);
  const save = useAdminMutation(
    (body: RoleInput) => (role === undefined ? apiSend<WrittenRole>('POST', '/admin/roles', body) : apiSend<WrittenRole>('PUT', `/admin/roles/${String(role.id)}`, body)),
    [adminKeys.roles, adminKeys.allViewers],
  );
  // A role just created is in the list before its page opens; its own name is not taken.
  const ownId = role?.id ?? save.data?.id;
  const error = nameError(draft.name, data.roles.filter((other) => other.id !== ownId).map((other) => other.name));
  const dirty = useMemo(() => draft.name.trim() !== draft.saved.name || !sameGrants(data.index, draft.tree.grants, draft.saved.grants), [data.index, draft.name, draft.saved, draft.tree.grants]);
  const guard = useLeaveGuard(dirty);
  const changed = useMemo(() => role !== undefined && !sameGrants(data.index, grantsOf(role), draft.saved.grants), [data.index, draft.saved, role]);
  const conflict = save.error instanceof ApiError && save.error.status === 409 && save.variables?.name === draft.name.trim();
  const stale = !save.isPending && (changed || conflict);

  function onSave() {
    if (save.isPending || stale) {
      return;
    }
    if (draft.name.trim() === '' || error !== null) {
      nameInput.current?.focus();
    } else if (!dirty) {
      setNotice('unchanged');
    } else {
      save.mutate(roleInput(data.index, draft.name, draft.tree.grants), {
        onSuccess: (next) => {
          if (next === null) {
            return;
          }
          if (role === undefined) {
            guard.allow();
            void navigate(`/settings/people/roles/${String(next.id)}`, { replace: true, state: { saved: true } });
          } else {
            draft.markSaved(next);
            setNotice('saved');
          }
        },
      });
    }
  }

  function onCancel() {
    if (!dirty) {
      void navigate('/settings/people/roles');
      return;
    }
    draft.discard();
    save.reset();
    setNotice('cancelled');
  }

  // What was said about the last save is about the draft as it was then.
  const stillSent = save.isError && JSON.stringify(save.variables) === JSON.stringify(roleInput(data.index, draft.name, draft.tree.grants));
  return { draft, save, error, dirty, stale, guard, nameInput, notice: dirty ? null : notice, failure: stillSent ? save.error : null, onSave, onCancel };
}

function saveNote({ saving, name, dirty, holders }: { saving: boolean; name: string; dirty: boolean; holders: number }): string {
  if (saving) {
    return t('form.saving');
  }
  if (name.trim() === '') {
    return t('roles.note_name');
  }
  if (!dirty) {
    return '';
  }
  return holders > 0 ? plural('roles.note_applies', holders, String(holders)) : t('roles.note_unsaved');
}

export function RoleEditor({ data, role }: { data: RoleData; role: WrittenRole | undefined }) {
  const { index, databases } = data;
  const { draft, save, error, dirty, stale, guard: { blocker, allow }, nameInput, notice, failure, onSave, onCancel } = useRoleSave(data, role);
  const { grants } = draft.tree;
  const holders = useMemo(() => (role === undefined ? [] : data.users.filter((user) => user.role_id === role.id)), [data.users, role]);
  const lost = useMemo(() => lossSentence(holders.length, lossesOf(index, databases, draft.saved.grants, grants)), [index, databases, holders.length, draft.saved.grants, grants]);
  const builds = useMemo(() => [...accessMap(index, grants.folders).values()].some((access) => access.level === 'build'), [index, grants.folders]);
  const blind = useMemo(() => {
    const canQuery = databases.some((db) => db.is_active && !db.field_suspended && grants.databases.has(db.id)
      && (!isProtected(db, grants) || grants.scopes?.get(db.id) === 'all') && (db.kind === 'mysql' || !grants.builderOnly.has(db.id)));
    return builds && !canQuery;
  }, [builds, databases, grants]);
  const actions = useMemo(() => ({ onLevel: draft.setLevel, onFold: draft.setOpen }), [draft.setLevel, draft.setOpen]);
  const saving = {
    note: saveNote({ saving: save.isPending, name: draft.name, dirty, holders: holders.length }),
    off: stale || draft.name.trim() === '' || error !== null || save.isPending,
    changed: dirty,
    onSave,
    onCancel,
  };

  return (
    <div className="max-w-290 wrap-anywhere">
      <RoleTrail name={role === undefined ? t('roles.new') : draft.saved.name} />
      <StickyHead>
        <RoleHeader {...saving} name={draft.name} error={error} inputRef={nameInput} onName={draft.setName} />
        <SaveResult stale={stale} notice={notice} error={failure} holders={holders.length} />
        <SentenceStrip index={index} databases={databases} grants={grants} />
        {lost !== '' && (
          <p role="status" className="mt-2.5 flex items-start gap-2 rounded-md border border-warn-line bg-warn-wash px-3 py-2.25 text-control text-pretty">
            <Icon name="warn" className="mt-1 text-warn" />
            <span>{lost}</span>
          </p>
        )}
      </StickyHead>
      <div className="mt-1 grid grid-cols-[minmax(0,1fr)_288px] items-start gap-4 max-sheet:grid-cols-1 max-phone:mt-3.5">
        <FolderSheet index={index} draft={draft.tree} actions={actions} onView={draft.setView} />
        <SideColumn holders={holders} databases={databases} grants={grants} builds={builds} blind={blind} onChange={draft.setDatabase} />
      </div>
      <footer className="mt-3.5 hidden grid-cols-2 gap-2 border-t border-seam py-2.5 max-phone:grid max-[320px]:grid-cols-1">
        <span role="status" className={`col-span-full text-label text-pretty ${lost === '' ? 'text-muted' : 'text-warn'}`}>
          {lost === '' ? saving.note : lost}
        </span>
        <SaveButtons {...saving} className="min-h-11" />
      </footer>
      {role !== undefined && (
        <div className="mt-4">
          <RoleLines data={data} role={role} holders={holders} allowLeave={allow} />
        </div>
      )}
      {blocker.state === 'blocked' && <LeaveDialog onLeave={blocker.proceed} onStay={blocker.reset} />}
    </div>
  );
}
