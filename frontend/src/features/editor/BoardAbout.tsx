/* The head of the edit page: the dashboard's name and description, written over in place, and the way to the board itself. */
import { useState, type KeyboardEvent } from 'react';
import { Link, useLocation } from 'react-router';

import type { DashboardUpdate, DashboardView } from '../../api/types';
import { Button, buttonClass, IconButton } from '../../components/Button';
import { Field, Form, inputClass } from '../../components/form';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { NAME_ROOM } from '../dashboards/cardTools';
import { BoardCrumbs, BoardDescription } from '../dashboards/DashboardHeader';
import { filtersToSend } from '../dashboards/filters';
import { useSaveDashboard } from './useSaveDashboard';

interface About {
  title: string;
  description: string;
}

/** The folder and the filters go back as saved; only the words change. */
export function aboutUpdate(dashboard: DashboardView, { title, description }: About): DashboardUpdate {
  return { folder_id: dashboard.folder_id, title: title.trim(), description: description.trim(), filters: filtersToSend(dashboard.filters) };
}

function AboutForm({ dashboard, onDone }: { dashboard: DashboardView; onDone: () => void }) {
  const [about, setAbout] = useState<About>({ title: dashboard.title, description: dashboard.description });
  const [nameless, setNameless] = useState(false);
  const update = useSaveDashboard(dashboard.id);

  function submit() {
    if (about.title.trim() === '') {
      setNameless(true);
      return;
    }
    update.mutate(aboutUpdate(dashboard, about), { onSuccess: onDone });
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && !update.isPending) {
      onDone();
    }
  }

  return (
    <div onKeyDown={onKeyDown} className="w-full max-w-2xl max-phone:order-last">
      <Form
        onSubmit={submit}
        submitLabel={t('action.save')}
        pending={update.isPending}
        error={update.error}
        actions={
          <Button disabled={update.isPending} onClick={onDone}>
            {t('action.cancel')}
          </Button>
        }
      >
        <Field label={t('browse.dashboard_name')} error={nameless ? 'browse.name_empty' : undefined}>
          {(props) => (
            <input
              {...props}
              autoFocus
              autoComplete="off"
              value={about.title}
              onChange={(event) => {
                setAbout({ ...about, title: event.target.value });
                setNameless(false);
              }}
              className={inputClass}
            />
          )}
        </Field>
        <Field label={t('dashboards.description')} hint={t('editor.description_hint')}>
          {(props) => (
            <textarea {...props} rows={2} value={about.description} onChange={(event) => setAbout({ ...about, description: event.target.value })} className={inputClass} />
          )}
        </Field>
      </Form>
    </div>
  );
}

export function BoardAbout({ dashboard }: { dashboard: DashboardView }) {
  const [editing, setEditing] = useState(false);
  // The pencil comes back in the form's place, and takes the focus that the form had.
  const [written, setWritten] = useState(false);
  // The board opens on the tab that is open here.
  const { search } = useLocation();
  return (
    // On a phone the way to the board stands beside the trail, and leaves the name its whole line.
    <header className="flex flex-wrap items-start justify-between gap-x-5 max-phone:items-center">
      <div className="min-w-0 max-phone:flex-1 phone:w-full">
        <BoardCrumbs dashboardId={dashboard.id} />
      </div>
      {editing ? (
        <AboutForm
          dashboard={dashboard}
          onDone={() => {
            setEditing(false);
            setWritten(true);
          }}
        />
      ) : (
        <div className={`${NAME_ROOM} max-phone:order-last max-phone:basis-full`}>
          {/* The pencil follows the name's last word, also where the name takes two lines. */}
          <div className="page-title min-w-0">
            <h1 className="inline wrap-anywhere">{dashboard.title}</h1>
            <span className="-my-2 ms-2 inline-block align-middle">
              <IconButton label={t('editor.about_edit')} autoFocus={written} onClick={() => setEditing(true)}>
                <Icon name="edit" />
              </IconButton>
            </span>
          </div>
          <BoardDescription dashboard={dashboard} />
        </div>
      )}
      <Link to={{ pathname: `/dashboards/${String(dashboard.id)}`, search }} className={`${buttonClass()} no-underline`}>
        <Icon name="eye" />
        {t('editor.open_dashboard')}
      </Link>
    </header>
  );
}
