// Moving a question to the trash. One a dashboard shows stays: the strip names those boards instead.

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router';

import { ApiError } from '../../api/client';
import { questionKeys, removeQuestion } from '../../api/questions';
import type { Question } from '../../api/types';
import { Button } from '../../components/Button';
import { showToast } from '../../components/toast';
import { plural, t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { ConfirmStrip } from '../browse/ConfirmStrip';
import { formatNumber } from '../dashboards/charts/format';
import { ITEM_VIEWS } from '../trash/itemViews';

/** Why it stays: the dashboards the user sees by name, and how many others show it. */
function InUse({ question, onDismiss }: { question: Question; onDismiss: () => void }) {
  const dismiss = useRef<HTMLButtonElement>(null);
  useEffect(() => dismiss.current?.focus(), []);
  const said = t('question.in_use').replace('{name}', question.title);
  const { dashboards, hidden_dashboards: hidden, trashed_dashboards: trashed } = question;
  return (
    <div role="group" aria-label={said} className="mt-3 flex flex-col items-start gap-2 rounded-md border border-seam-strong bg-panel-2 px-3.5 py-3">
      <p className="text-control text-ink">
        {said}
        {dashboards.length + hidden > 0 && <small className="block text-label text-muted">{t('question.in_use_next')}</small>}
      </p>
      {dashboards.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {dashboards.map((dashboard) => (
            <li key={dashboard.id}>
              <Link to={`/dashboards/${String(dashboard.id)}`} className="text-control text-accent-text">
                {dashboard.title}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {hidden > 0 && (
        <p className="text-label text-muted">{plural(dashboards.length > 0 ? 'question.hidden_boards' : 'question.only_hidden', hidden, formatNumber(hidden))}</p>
      )}
      {trashed > 0 && (
        <p className="text-label text-muted">
          {plural('question.trashed_boards', trashed, formatNumber(trashed))} {t('question.in_use_trash')}
        </p>
      )}
      <Button ref={dismiss} onClick={onDismiss}>
        {t('browse.ok')}
      </Button>
    </div>
  );
}

export function RemoveQuestion({ question, onDismiss }: { question: Question; onDismiss: () => void }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const remove = useAdminMutation(
    () => removeQuestion(question.id),
    ITEM_VIEWS,
    () => {
      client.removeQueries({ queryKey: questionKeys.one(question.id) });
      void navigate(`/folders/${String(question.folder_id)}`);
      showToast({ text: t('question.trashed').replace('{name}', question.title) });
    },
  );
  if (question.dashboards.length + question.hidden_dashboards + question.trashed_dashboards > 0) {
    return <InUse question={question} onDismiss={onDismiss} />;
  }
  // Put on a board since the page was read: reading it again brings the names to show.
  const refused = (error: Error) => {
    if (error instanceof ApiError && error.code === 'question_in_use') {
      void client.invalidateQueries({ queryKey: questionKeys.one(question.id) });
    }
  };
  return (
    <div className="mt-3">
      <ConfirmStrip
        question={t('question.trash_question').replace('{name}', question.title)}
        detail={t('browse.trash_detail')}
        confirmLabel={t('action.move_to_trash')}
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate(undefined, { onError: refused })}
        onDismiss={onDismiss}
      />
    </div>
  );
}
