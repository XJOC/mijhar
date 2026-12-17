import { useQueryClient } from '@tanstack/react-query';
import { useReducer } from 'react';
import { useParams } from 'react-router';

import { accessKey } from '../../../api/session';
import type { Project } from '../../../api/types';
import { Button } from '../../../components/Button';
import { EmptyState } from '../../../components/EmptyState';
import { QueryView } from '../../../components/QueryView';
import { t } from '../../../i18n';
import { useMe } from '../../auth/useMe';
import { AdminPage } from '../AdminPage';
import { useProjects } from '../adminQueries';
import { parsePositiveInt } from '../validate';
import { ImpactReview } from './ImpactReview';
import { LocalRevoke } from './LocalRevoke';
import { RoleDecisions, makeDraft } from './RoleDecisions';
import { SuspendSource } from './SuspendSource';
import type { Decision, Draft, Settings } from './api';
import { refreshAccess, useFieldSettings } from './useFieldSettings';

export function FieldsPage() {
  const id = parsePositiveInt(useParams().id ?? '');
  const me = useMe();
  return (
    <AdminPage title={t('fieldPage.title')}>
      <QueryView query={me}>
        {(user) => {
          if (user.role !== 'admin') return <p role="alert">{t('errors.forbidden')}</p>;
          if (id === null) return <EmptyState message={t('page.not_found')} />;
          const identity = accessKey(user);
          return <Source key={identity} id={id} identity={identity} />;
        }}
      </QueryView>
    </AdminPage>
  );
}

function Source({ id, identity }: { id: number; identity: string }) {
  const projects = useProjects();
  return (
    <QueryView query={projects}>
      {(data) => {
        const project = data.find((item) => item.id === id);
        if (!project) return <EmptyState message={t('page.not_found')} />;
        if (project.kind !== 'mysql') return <EmptyState message={t('fieldPage.unsupported')} />;
        return <SourceSettings key={id} project={project} identity={identity} />;
      }}
    </QueryView>
  );
}

function SourceSettings({ project, identity }: { project: Project; identity: string }) {
  const settings = useFieldSettings(project.id, identity);
  const client = useQueryClient();
  return (
    <div className="flex min-w-0 flex-col gap-4 text-body wrap-anywhere">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-title font-semibold"><bdi>{project.name}</bdi></h2>
        <span className="text-ink-2">{t('projects.kind_mysql')}</span>
        {!project.is_active && <span className="text-down">{t('projects.inactive')}</span>}
      </header>
      <QueryView query={settings}>
        {(data) => (
          <FieldEditor
            key={data.revision}
            projectId={project.id}
            settings={data}
            onSaved={() => void refreshAccess(client, identity)}
          />
        )}
      </QueryView>
    </div>
  );
}

type Edit = { changes: ReadonlyMap<number, Decision>; draft: Draft | null; generation: number };
type Action = { type: 'change'; decision: Decision } | { type: 'preview'; draft: Draft } | { type: 'back' | 'cancel' };

export const initialEdit: Edit = { changes: new Map(), draft: null, generation: 0 };

export function editFields(state: Edit, action: Action): Edit {
  switch (action.type) {
    case 'change': {
      const changes = new Map(state.changes);
      changes.set(action.decision.role_id, action.decision);
      return { ...state, changes, draft: null };
    }
    case 'preview':
      return { ...state, draft: action.draft };
    case 'back':
      return { ...state, draft: null };
    case 'cancel':
      return { ...initialEdit, generation: state.generation + 1 };
  }
}

type EditorProps = { projectId: number; settings: Settings; onSaved: () => void };

function FieldEditor({ projectId, settings, onSaved }: EditorProps) {
  const [edit, dispatch] = useReducer(editFields, initialEdit);
  const draft = makeDraft(settings, edit.changes);
  const shared = { projectId, settings, onSaved };
  const suspended = settings.state === 'suspended';
  const action = 'h-auto! min-h-11 max-w-full whitespace-normal! px-4 py-2 text-body!';
  return (
    <>
      <p className={suspended ? 'font-medium text-down' : 'text-ink-2'}>{t(`fieldPage.${settings.state}`)}</p>
      {edit.draft ? (
        <ImpactReview {...shared} draft={edit.draft} onBack={() => dispatch({ type: 'back' })} />
      ) : (
        <div key={edit.generation} className="flex min-w-0 flex-col gap-4">
          {settings.roles.length === 0 ? <EmptyState message={t('fieldPage.empty')} /> : (
            <>
              <RoleDecisions
                projectId={projectId}
                settings={settings}
                changes={edit.changes}
                onChange={(decision) => dispatch({ type: 'change', decision })}
              />
              <div className="flex flex-wrap gap-3">
                <Button
                  variant="primary"
                  className={action}
                  disabled={!draft}
                  onClick={() => draft && dispatch({ type: 'preview', draft })}
                >
                  {t('fieldPage.preview')}
                </Button>
                {edit.changes.size > 0 && (
                  <Button className={action} onClick={() => dispatch({ type: 'cancel' })}>
                    {t('action.cancel')}
                  </Button>
                )}
              </div>
            </>
          )}
          {settings.state !== 'legacy' && settings.roles.some((role) => role.mode !== 'none') && (
            <LocalRevoke {...shared} />
          )}
          {settings.state === 'protected' && <SuspendSource {...shared} />}
        </div>
      )}
    </>
  );
}
