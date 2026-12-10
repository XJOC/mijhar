import { Button } from '../../../components/Button';
import { SkeletonBar } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { useSettings } from '../../dashboards/useBoardLayout';
import { useIdentity } from '../../identity/useIdentity';
import { IdentityEditor } from './IdentityEditor';
import { PageHead } from './PageHead';

const nothing = () => undefined;

function Head({ note }: { note: string }) {
  return <PageHead note={{ tone: 'muted', text: note }} busy={false} canSave={false} canCancel={false} onSave={nothing} onCancel={nothing} onPreview={nothing} />;
}

/** The shape of the screen while the identity is on its way. */
function Loading() {
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true" className="grid min-h-0 flex-1 grid-cols-[400px_minmax(0,1fr)] max-sheet:grid-cols-[360px_minmax(0,1fr)] max-phone:block">
      <div className="border-e border-seam bg-panel max-phone:border-e-0">
        {[0, 1, 2, 3, 4].map((step) => (
          <div key={step} className="flex items-center gap-3 border-b border-seam px-4 py-3.5">
            <span className="size-6 shrink-0 animate-pulse rounded-full bg-skel" />
            <span className="flex flex-1 flex-col gap-1.5">
              <SkeletonBar className="w-2/5" />
              <SkeletonBar className="h-2.5 w-3/5" />
            </span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 content-start gap-4 px-6 py-3.5 max-sheet:grid-cols-1 max-phone:hidden">
        {[0, 1].map((frame) => (
          <div key={frame} className="flex flex-col gap-2">
            <SkeletonBar className="h-2.5 w-1/5" />
            <SkeletonBar className="h-130 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="flex max-w-prose flex-col items-start gap-2.5 px-6 py-8 max-phone:px-3.5">
      <p className="text-control text-ink-2">{t('identity.load_failed')}</p>
      <Button onClick={onRetry}>{t('action.retry')}</Button>
    </div>
  );
}

/** Settings › الهوية والمظهر: the organization's name, logo, colours and card shape. */
export function IdentityPage() {
  const identity = useIdentity();
  const settings = useSettings();
  if (identity.data !== undefined && settings.data !== undefined) {
    return <IdentityEditor identity={identity.data} layout={settings.data.board_layout} />;
  }
  const failed = identity.isError || settings.isError;
  const retry = () => {
    for (const query of [identity, settings]) {
      if (query.isError) {
        void query.refetch();
      }
    }
  };
  return (
    <div className="flex h-full min-h-0 flex-col max-phone:h-auto">
      <Head note={failed ? '' : t('state.loading')} />
      {failed ? <LoadFailed onRetry={retry} /> : <Loading />}
    </div>
  );
}
