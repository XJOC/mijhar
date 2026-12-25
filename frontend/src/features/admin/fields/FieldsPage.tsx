import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';

import { accessKey } from '../../../api/session';
import type { Project } from '../../../api/types';
import { Button, buttonClass } from '../../../components/Button';
import { EmptyBlock, EmptyState } from '../../../components/EmptyState';
import { Icon } from '../../../components/icons';
import { QueryView } from '../../../components/QueryView';
import { plural, t } from '../../../i18n';
import { useMe } from '../../auth/useMe';
import { AdminPage } from '../AdminPage';
import { useProjects } from '../adminQueries';
import { fill } from '../../dashboards/drill';
import { quoted } from '../roles/sentence';
import { RowsLoading } from '../RowsLoading';
import { parsePositiveInt } from '../validate';
import type { Decision, Draft, FieldState, Settings } from './api';
import { makeDraft } from './decisions';
import { ImpactReview } from './ImpactReview';
import { RoleDecisions, waiting, type Changes } from './RoleDecisions';
import { SuspendSource } from './SuspendSource';
import { refreshAccess, useFieldSettings } from './useFieldSettings';

/** The database by its name, which leads to its own page. */
function Subject({ project }: { project: Project }) {
  const [before, after] = t('fieldPage.lede').split('{name}');
  return (
    <>
      {before}
      <Link to={`/settings/databases/${String(project.id)}`} className="font-medium text-accent-text hover:underline">{quoted(project.name)}</Link>
      {after}
      {!project.is_active && <span className="text-down"> {t('fieldPage.inactive')}</span>}
    </>
  );
}

function Page({ project, children }: { project?: Project; children: ReactNode }) {
  return <AdminPage title={t('fieldPage.title')} lede={project && <Subject project={project} />}>{children}</AdminPage>;
}

export function FieldsPage() {
  const id = parsePositiveInt(useParams().id ?? '');
  const me = useMe();
  if (me.data === undefined) return <Page><QueryView query={me} loading={<RowsLoading />} failed={t('fieldPage.failed')}>{() => null}</QueryView></Page>;
  if (me.data.role !== 'admin') return <Page><p role="alert">{t('errors.forbidden')}</p></Page>;
  if (id === null) return <Page><EmptyState message={t('page.not_found')} /></Page>;
  const identity = accessKey(me.data);
  return <Source key={identity} id={id} identity={identity} />;
}

function Source({ id, identity }: { id: number; identity: string }) {
  const projects = useProjects();
  const project = projects.data?.find((item) => item.id === id);
  return (
    <Page {...(project && { project })}>
      <QueryView query={projects} loading={<RowsLoading />} failed={t('fieldPage.failed')}>
        {() => {
          if (!project) return <EmptyState message={t('page.not_found')} />;
          if (project.kind !== 'mysql') return <EmptyState message={t('fieldPage.unsupported')} />;
          return <SourceSettings key={id} projectId={id} identity={identity} />;
        }}
      </QueryView>
    </Page>
  );
}

function SourceSettings({ projectId, identity }: { projectId: number; identity: string }) {
  const settings = useFieldSettings(projectId, identity);
  const client = useQueryClient();
  const navigate = useNavigate();
  function saved() {
    // Who may see what is read anew, which takes this page down and builds it again, so the news waits in its address.
    void navigate(`/settings/databases/${String(projectId)}/fields`, { replace: true, state: { saved: true } });
    void refreshAccess(client, identity);
  }
  return (
    <QueryView query={settings} loading={<RowsLoading />} failed={t('fieldPage.failed')}>
      {(data) => <FieldEditor key={data.revision} projectId={projectId} settings={data} onSaved={saved} />}
    </QueryView>
  );
}

/** Whether the protection is on, and what that means for the people who read from this database. */
function Protection({ state, saved }: { state: FieldState; saved: boolean }) {
  const tone = { legacy: 'text-muted', protected: 'text-up', suspended: 'text-down' }[state];
  const heading = useRef<HTMLHeadingElement>(null);
  // The save took the page down with the button that was pressed, so the focus goes on from what it led to.
  useEffect(() => {
    if (saved) heading.current?.focus({ preventScroll: true });
  }, [saved]);
  return (
    <div className="border-b border-grid px-5 pt-4 pb-3.5 max-phone:px-4">
      <h2 ref={heading} tabIndex={-1} aria-describedby={saved ? 'fields-saved' : undefined} className="flex items-start gap-2 text-title-card font-semibold outline-none">
        <Icon name={state === 'suspended' ? 'warn' : 'lock'} className={`mt-0.75 shrink-0 ${tone}`} />
        {t(`fieldPage.${state}`)}
      </h2>
      <p className="mt-1 max-w-[88ch] text-control text-ink-2 text-pretty">{t(`fieldPage.${state}_text`)}</p>
      {saved && <p id="fields-saved" role="status" className="mt-1 text-label font-medium text-up">{t('fieldPage.saved')}</p>}
    </div>
  );
}

type Edit = {
  changes: Changes;
  draft: Draft | null;
  /** Goes up when the choices are dropped, so what was half typed under a role goes with them. */
  generation: number;
  /** The review was left: the button that led to it takes the focus again. */
  returned: boolean;
};
type Action = { type: 'change'; decision: Decision } | { type: 'keep'; id: number } | { type: 'preview'; draft: Draft } | { type: 'back' | 'cancel' };

export const initialEdit: Edit = { changes: new Map(), draft: null, generation: 0, returned: false };

export function editFields(state: Edit, action: Action): Edit {
  switch (action.type) {
    case 'change': {
      const changes = new Map(state.changes);
      changes.set(action.decision.role_id, action.decision);
      return { ...state, changes, draft: null, returned: false };
    }
    case 'keep': {
      const changes = new Map(state.changes);
      changes.delete(action.id);
      return { ...state, changes, draft: null, returned: false };
    }
    case 'preview':
      return { ...state, draft: action.draft };
    case 'back':
      return { ...state, draft: null, returned: true };
    case 'cancel':
      return { ...initialEdit, generation: state.generation + 1 };
  }
}

/** Whether the page was opened by its own save. It says so once: reading it again, or coming back to it, is no save. */
function useArrival(): boolean {
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  const [saved] = useState(() => (state as { saved?: boolean } | null)?.saved === true);
  useEffect(() => {
    if (saved) void navigate(pathname, { replace: true, state: null });
  }, [saved, pathname, navigate]);
  return saved;
}

type EditorProps = { projectId: number; settings: Settings; onSaved: () => void };

function FieldEditor({ projectId, settings, onSaved }: EditorProps) {
  const { state, roles } = settings;
  const [edit, dispatch] = useReducer(editFields, initialEdit);
  const arrived = useArrival();
  const [open, setOpen] = useState(() => waiting(settings, edit.changes)[0]?.id);
  const sheet = useRef<HTMLElement>(null);
  const shared = { projectId, settings, onSaved };
  const draft = makeDraft(settings, edit.changes);
  const left = waiting(settings, edit.changes);
  /** The role the button leads to while something is left to choose: the open one when it waits too. */
  const next = left.find((role) => role.id === open) ?? left[0];

  if (edit.draft) return <ImpactReview {...shared} draft={edit.draft} onBack={() => dispatch({ type: 'back' })} />;
  if (roles.length === 0) {
    return (
      <>
        <EmptyBlock title={t('fieldPage.empty')}>
          <Link to="/settings/people/roles/new" className={`${buttonClass()} no-underline`}>{t('roles.new')}</Link>
        </EmptyBlock>
        <SuspendSource {...shared} />
      </>
    );
  }
  /** With something left to choose the button leads to it, so it is never a dead end. */
  function goOn() {
    if (draft) return dispatch({ type: 'preview', draft });
    setOpen(next?.id);
    requestAnimationFrame(() => sheet.current?.querySelector<HTMLElement>('[data-wanted]')?.focus());
  }
  function dropChoices() {
    dispatch({ type: 'cancel' });
    setOpen(waiting(settings, initialEdit.changes)[0]?.id);
    // The button that was pressed goes with the choices, so the focus is on the first role again.
    requestAnimationFrame(() => sheet.current?.querySelector('button')?.focus());
  }
  return (
    <>
      <section ref={sheet} key={edit.generation} className="min-w-0 overflow-hidden rounded-sheet bg-panel">
        <Protection state={state} saved={arrived && edit === initialEdit} />
        <RoleDecisions
          {...shared} changes={edit.changes} open={open} onOpen={setOpen}
          onChange={(decision) => dispatch({ type: 'change', decision })} onKeep={(id) => dispatch({ type: 'keep', id })}
        />
      </section>
      {/* While protected there is nothing to look at until a role is changed. */}
      {(state !== 'protected' || edit.changes.size > 0) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button variant="primary" autoFocus={edit.returned} aria-describedby={next && 'fields-left'} onClick={goOn}>{t('fieldPage.preview')}</Button>
          {edit.changes.size > 0 && <Button onClick={dropChoices}>{t('action.cancel')}</Button>}
          {next && (
            <p id="fields-left" className="text-label text-ink-2">
              {fill(plural('fieldPage.left', left.length, String(left.length)), { name: quoted(next.name) })}
            </p>
          )}
        </div>
      )}
      <SuspendSource {...shared} />
    </>
  );
}
