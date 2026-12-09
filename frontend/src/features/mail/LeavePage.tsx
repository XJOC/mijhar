import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';

import { fetchLeaveName, leaveAlert } from '../../api/alerts';
import { ApiError } from '../../api/client';
import { Button, buttonClass } from '../../components/Button';
import { RequestError } from '../../components/form';
import { Icon } from '../../components/icons';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { fill } from '../dashboards/drill';
import { StateNote } from './StateNote';

function HomeLink({ label }: { label: string }) {
  return (
    <Link to="/" className={`${buttonClass()} no-underline`}>
      {label}
    </Link>
  );
}

/**
 * `/alerts/:id/leave`, where the email's "أوقف وصوله إليّ" and its List-Unsubscribe header point. It needs a
 * signed-in session, so a link in a forwarded message stops nothing for anyone else: the server acts on the
 * person who is signed in, and a person who is not a recipient gets "not found". It asks first, then stops.
 */
export function AlertLeavePage() {
  const id = Number(useParams().id);
  const valid = Number.isSafeInteger(id) && id > 0;
  const named = useQuery({ queryKey: ['alerts', 'leave', id], queryFn: ({ signal }) => fetchLeaveName(id, signal), enabled: valid, retry: false });
  const leave = useMutation({ mutationFn: () => leaveAlert(id) });

  let content = <Skeleton lines={3} />;
  if (!valid || (named.isError && named.error instanceof ApiError && named.error.status === 404)) {
    content = (
      <StateNote title={t('leave.not_found')} glyph={<Icon name="info" className="text-muted" />} actions={<HomeLink label={t('action.home')} />}>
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
      <StateNote title={fill(t('leave.done'), { name: named.data.name })} glyph={<Icon name="check" className="text-up" />} actions={<HomeLink label={t('action.home')} />}>
        <p>{t('leave.done_text')}</p>
      </StateNote>
    );
  } else if (named.isSuccess) {
    content = (
      <StateNote
        title={fill(t('leave.ask'), { name: named.data.name })}
        glyph={<Icon name="bell" className="text-muted" />}
        actions={
          <>
            <Button variant="primary" disabled={leave.isPending} onClick={() => leave.mutate()}>
              {leave.isPending ? t('form.saving') : t('leave.confirm')}
            </Button>
            <HomeLink label={t('action.cancel')} />
            <RequestError error={leave.error} />
          </>
        }
      >
        <p>{t('leave.ask_text')}</p>
      </StateNote>
    );
  }
  return <main className="mx-auto w-full max-w-2xl px-6 py-8 max-phone:px-4">{content}</main>;
}
