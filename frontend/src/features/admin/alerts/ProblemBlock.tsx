import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';

import { codeMessage } from '../../../api/errors';
import { apiSend } from '../../../api/client';
import type { AlertDetail, ConnectionTestResult } from '../../../api/types';
import { Button, buttonClass } from '../../../components/Button';
import { RequestError } from '../../../components/form';
import { Icon } from '../../../components/icons';
import { t, type MessageKey } from '../../../i18n';
import { isQueryCard } from '../../dashboards/cardKind';
import { fill } from '../../dashboards/drill';
import { cardEditorPath } from '../../dashboards/cardTools';
import { peekDashboard, peekQueryKey } from '../../dashboards/useDashboard';

interface Block {
  tone: 'failed' | 'partial';
  heading: MessageKey;
  cause: string;
  fix: MessageKey | null;
  /** Which way out the buttons lead to; none on a message that did not fully arrive. */
  remedy: 'column' | 'filters' | 'connection' | null;
  /** Said at the end of the failed blocks: no message will come about this number until the cause is fixed. */
  silent: boolean;
}

/** The names of the people whose address the mail server refused, from the newest event that reached out. */
export function rejectedPeople(alert: AlertDetail): { id: number; name: string }[] {
  const latest = alert.events.find((event) => event.kind === 'fired' || event.kind === 'reminded');
  if (latest === undefined || alert.state !== 'met') {
    return [];
  }
  return latest.rejected_user_ids.flatMap((id) => {
    const person = alert.recipients.find((recipient) => recipient.user_id === id);
    return person === undefined || person.left ? [] : [{ id, name: person.name }];
  });
}

/** What a failed check asks for, by its cause. Any cause not named here is the connection. */
const REMEDIES: Record<string, Pick<Block, 'fix' | 'remedy'>> = {
  alert_column_missing: { fix: 'alert.fix_column', remedy: 'column' },
  alert_value_empty: { fix: 'alert.fix_empty', remedy: 'connection' },
  // Its cause already says what to do, in the words every screen uses for it.
  saved_filter_missing: { fix: null, remedy: 'filters' },
};

const CONNECTION: Pick<Block, 'fix' | 'remedy'> = { fix: 'alert.fix_connection', remedy: 'connection' };

/** What the problem block says, or null when the alert has no problem to show. */
export function blockOf(alert: AlertDetail): Block | null {
  if (alert.paused) {
    return null;
  }
  if (alert.state === 'failed') {
    return { tone: 'failed', heading: 'alert.state.failed', cause: codeMessage(alert.last_error_code), ...(REMEDIES[alert.last_error_code ?? ''] ?? CONNECTION), silent: true };
  }
  return rejectedPeople(alert).length > 0
    ? { tone: 'partial', heading: 'alert.partial_heading', cause: t('alert.partial_cause'), fix: null, remedy: null, silent: false }
    : null;
}

interface ProblemBlockProps {
  alert: AlertDetail;
  /** When the last check was, which is all that a manual check changes here when it fails like the one before. */
  checked: string;
  onRemove: (userId: number) => void;
  removing: boolean;
}

/**
 * The database the alert's card reads from, which the alert does not name. The
 * dashboard is read when the test is asked for and not before, as a peek so it does not count as opened.
 */
export async function cardProject(client: QueryClient, alert: Pick<AlertDetail, 'widget_id' | 'dashboard_id'>): Promise<number> {
  const view = await client.fetchQuery({ queryKey: peekQueryKey(alert.dashboard_id), queryFn: ({ signal }) => peekDashboard(alert.dashboard_id, signal) });
  const card = view.widgets.filter(isQueryCard).find((widget) => widget.id === alert.widget_id);
  // A query card always names its database.
  if (card === undefined || card.project_id === null) {
    throw new Error('the card of the alert is not on its dashboard');
  }
  return card.project_id;
}

/** Tries the connection of the database a failed query reads from, which is looked up when the button is pressed. */
export function TestConnection({ project }: { project: () => number | Promise<number> }) {
  const test = useMutation({ mutationFn: async () => apiSend<ConnectionTestResult>('POST', `/admin/projects/${String(await project())}/test`) });
  return (
    <>
      <Button disabled={test.isPending} onClick={() => test.mutate()}>
        {t('alert.test_connection')}
      </Button>
      {test.isSuccess && test.data?.ok === true && <span role="status" className="text-label text-up">{t('alert.connection_ok')}</span>}
      <RequestError error={test.error} />
    </>
  );
}

function CardConnection({ alert }: { alert: AlertDetail }) {
  const client = useQueryClient();
  return <TestConnection project={() => cardProject(client, alert)} />;
}

/** The failed check or the message that did not fully arrive: what happened, why, what to do, and the way to do it. Checking again is with the alert's own actions, over this. */
export function ProblemBlock({ alert, checked, onRemove, removing }: ProblemBlockProps) {
  const block = blockOf(alert);
  if (block === null) {
    return null;
  }
  const tone = block.tone === 'failed' ? 'bg-down-wash' : 'bg-warn/10';
  const rejected = rejectedPeople(alert);
  return (
    <section role="status" aria-label={t(block.heading)} className={`mx-4 flex flex-col gap-2 rounded-md px-3.5 py-3 ${tone}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className={`flex items-center gap-1.5 text-control font-semibold ${block.tone === 'failed' ? 'text-down' : 'text-warn'}`}>
          <Icon name="warn" size={16} />
          {t(block.heading)}
        </h3>
        {block.tone === 'failed' && <span className="text-label text-ink-2">{checked}</span>}
      </div>
      <p className="text-label text-ink-2 text-pretty">{block.cause}</p>
      {block.silent && <p className="text-label font-medium text-ink text-pretty">{t('alert.no_message_until_fixed')}</p>}
      {block.fix !== null && (
        <p className="text-label text-ink-2 text-pretty">
          <span className="font-medium text-ink">{t('alert.what_to_do')} </span>
          {t(block.fix)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {block.remedy === 'column' && (
          <Link to={cardEditorPath({ id: alert.widget_id, dashboard_id: alert.dashboard_id })} className={`${buttonClass()} no-underline`}>
            {t('alert.open_card')}
          </Link>
        )}
        {(block.remedy === 'column' || block.remedy === 'filters') && (
          <Link to={`/settings/alerts/${String(alert.id)}/edit`} className={`${buttonClass()} no-underline`}>
            {t(block.remedy === 'column' ? 'alert.change_watched' : 'action.edit')}
          </Link>
        )}
        {block.remedy === 'connection' && <CardConnection alert={alert} />}
        {block.tone === 'partial' &&
          rejected.map((person) => (
            <Button key={person.id} disabled={removing} onClick={() => onRemove(person.id)}>
              {fill(t('alert.remove_recipient'), { name: person.name })}
            </Button>
          ))}
      </div>
    </section>
  );
}
