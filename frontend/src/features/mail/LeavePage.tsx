import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';

import { fetchLeaveName, leaveAlert } from '../../api/alerts';
import { ApiError } from '../../api/client';
import { fetchReportLeaveName, leaveReport } from '../../api/reports';
import { Button, buttonClass, WAITING } from '../../components/Button';
import { RequestError } from '../../components/form';
import { Icon } from '../../components/icons';
import { Skeleton } from '../../components/Skeleton';
import { t, type MessageKey } from '../../i18n';
import { fill } from '../dashboards/drill';
import { StateNote } from './StateNote';

export type LeaveKind = 'alerts' | 'schedules';

interface Words {
  ask_text: MessageKey;
  done_text: MessageKey;
  not_found: MessageKey;
}

// An alert and a scheduled report are stopped the same way and told apart only in words.
const KINDS: Record<LeaveKind, { name: typeof fetchLeaveName; leave: typeof leaveAlert; words: Words }> = {
  alerts: { name: fetchLeaveName, leave: leaveAlert, words: { ask_text: 'leave.ask_text', done_text: 'leave.done_text', not_found: 'leave.not_found' } },
  schedules: { name: fetchReportLeaveName, leave: leaveReport, words: { ask_text: 'report.leave.ask_text', done_text: 'report.leave.done_text', not_found: 'report.leave.not_found' } },
};

const focus = (link: HTMLAnchorElement | null) => link?.focus();

/** `next`: it takes the place of the button that was just pressed, so it takes its focus. */
function HomeLink({ label, next = false }: { label: string; next?: boolean }) {
  return (
    <Link ref={next ? focus : undefined} to="/" className={`${buttonClass()} no-underline`}>
      {label}
    </Link>
  );
}

/**
 * `/alerts/:id/leave` and `/schedules/:id/leave`, where the email's "أوقف وصوله إليّ" and its List-Unsubscribe
 * header point. It needs a signed-in session, so a link in a forwarded message stops nothing for anyone else:
 * the server acts on the person who is signed in, and a person who is not a recipient gets "not found". It asks
 * first, then stops.
 */
export function LeavePage({ kind }: { kind: LeaveKind }) {
  const id = Number(useParams().id);
  const valid = Number.isSafeInteger(id) && id > 0;
  const { name, leave: stop, words } = KINDS[kind];
  const named = useQuery({ queryKey: [kind, 'leave', id], queryFn: ({ signal }) => name(id, signal), enabled: valid, retry: false });
  const leave = useMutation({ mutationFn: () => stop(id) });

  let content = <Skeleton lines={3} />;
  if (!valid || (named.isError && named.error instanceof ApiError && named.error.status === 404)) {
    content = (
      <StateNote title={t(words.not_found)} glyph={<Icon name="info" className="text-muted" />} actions={<HomeLink label={t('action.home')} />}>
        <p>{t('leave.not_found_text')}</p>
      </StateNote>
    );
  } else if (named.isError) {
    content = (
      <StateNote alert title={t('leave.failed')} glyph={<Icon name="warn" className="text-down" />} actions={<Button onClick={() => void named.refetch()}>{t('action.retry')}</Button>}>
        <RequestError error={named.error} />
      </StateNote>
    );
  } else if (leave.isSuccess && named.isSuccess) {
    content = (
      <StateNote title={fill(t('leave.done'), { name: named.data.name })} glyph={<Icon name="check" className="text-up" />} actions={<HomeLink next label={t('action.home')} />}>
        <p>{t(words.done_text)}</p>
      </StateNote>
    );
  } else if (named.isSuccess) {
    content = (
      <StateNote
        title={fill(t('leave.ask'), { name: named.data.name })}
        glyph={<Icon name="bell" className="text-muted" />}
        actions={
          <>
            <Button variant="primary" aria-disabled={leave.isPending} className={WAITING} onClick={() => { if (!leave.isPending) leave.mutate(); }}>
              {leave.isPending ? t('form.saving') : t('leave.confirm')}
            </Button>
            <HomeLink label={t('action.cancel')} />
            <RequestError error={leave.error} />
          </>
        }
      >
        <p>{t(words.ask_text)}</p>
      </StateNote>
    );
  }
  return <main className="mx-auto w-full max-w-2xl px-6 py-8 max-phone:px-4">{content}</main>;
}
