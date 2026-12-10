import { useState } from 'react';

import type { DashboardUpdate, DashboardView } from '../../api/types';
import { Button } from '../../components/Button';
import { Field, Form, inputClass } from '../../components/form';
import { t } from '../../i18n';
import { filtersToSend } from '../dashboards/filters';
import { useSaveDashboard } from './useSaveDashboard';

/** The title, folder and filters go back as saved; only the description changes. */
export function descriptionUpdate(dashboard: DashboardView, description: string): DashboardUpdate {
  return { folder_id: dashboard.folder_id, title: dashboard.title, description: description.trim(), filters: filtersToSend(dashboard.filters) };
}

/** The line viewers read under the dashboard's title, saved on its own with its own status. */
export function DescriptionSection({ dashboard }: { dashboard: DashboardView }) {
  const [text, setText] = useState(dashboard.description);
  const [saved, setSaved] = useState(false);
  const update = useSaveDashboard(dashboard.id);
  const dirty = text.trim() !== dashboard.description;

  function submit() {
    update.mutate(descriptionUpdate(dashboard, text), {
      onSuccess: () => {
        setText((current) => current.trim());
        setSaved(true);
      },
    });
  }

  const status = update.isPending ? null : saved && !dirty ? t('editor.description_saved') : dirty ? t('editor.note_dirty') : null;
  const actions = (
    <>
      <Button
        onClick={() => {
          setText(dashboard.description);
          setSaved(false);
        }}
        disabled={!dirty}
      >
        {t('action.cancel')}
      </Button>
      {status !== null && (
        <span role="status" className={saved && !dirty ? 'text-label text-up' : 'text-label text-muted'}>
          {status}
        </span>
      )}
    </>
  );
  return (
    <Form onSubmit={submit} submitLabel={t('editor.description_save')} pending={update.isPending} error={update.error} actions={actions} primary={dirty}>
      <Field label={t('dashboards.description')} hint={t('editor.description_hint')}>
        {(props) => (
          <textarea
            {...props}
            rows={2}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setSaved(false);
            }}
            className={inputClass}
          />
        )}
      </Field>
    </Form>
  );
}
