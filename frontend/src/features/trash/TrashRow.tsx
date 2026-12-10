import { useId, useState } from 'react';

import { purgeTrashed, restoreTrashed, type TrashItem } from '../../api/trash';
import { Button } from '../../components/Button';
import { RequestError } from '../../components/form';
import { Icon } from '../../components/icons';
import { showToast } from '../../components/toast';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { ConfirmStrip } from '../browse/ConfirmStrip';
import { agoWords } from '../browse/when';
import { LockLine } from '../dashboards/Lock';
import { ITEM_VIEWS } from './itemViews';

const WORDS = {
  dashboard: { glyph: 'grid', kind: 'trash.kind_dashboard', moved: 'trash.moved_dashboard', warning: 'trash.purge_dashboard_detail' },
  question: { glyph: 'bookmark', kind: 'trash.kind_question', moved: 'trash.moved_question', warning: 'trash.purge_question_detail' },
} as const;

/** Both actions take the row away, so `onGone` moves the focus somewhere that stays. */
function useRowActions(item: TrashItem, onGone: () => void) {
  const said = (key: 'trash.restored' | 'trash.purged') => () => {
    onGone();
    showToast({ text: t(key).replace('{name}', item.title) });
  };
  const restore = useAdminMutation(() => restoreTrashed(item), ITEM_VIEWS, said('trash.restored'));
  const purge = useAdminMutation(() => purgeTrashed(item), ITEM_VIEWS, said('trash.purged'));
  return { restore, purge };
}

interface ButtonsProps {
  item: TrashItem;
  /** The lock's sentence, which turns both off. */
  lockId: string | undefined;
  busy: boolean;
  restoring: boolean;
  /** The permanent delete's confirmation is open. */
  asking: boolean;
  onRestore: () => void;
  onPurge: () => void;
}

function Buttons({ item, lockId, busy, restoring, asking, onRestore, onPurge }: ButtonsProps) {
  const off = lockId !== undefined || busy;
  const named = (key: 'trash.restore_named' | 'trash.purge_named') => t(key).replace('{name}', item.title);
  return (
    <div className="flex flex-wrap items-center gap-2 max-phone:ps-7">
      <Button disabled={off} aria-label={named('trash.restore_named')} aria-describedby={lockId} onClick={onRestore} className="max-phone:h-10">
        {restoring ? t('form.saving') : t('trash.restore')}
      </Button>
      <Button variant="danger" disabled={off} aria-expanded={asking} aria-label={named('trash.purge_named')} aria-describedby={lockId} onClick={onPurge} className="max-phone:h-10">
        {t('trash.purge')}
      </Button>
    </div>
  );
}

/** One thing in the trash: what it was and where, and the two ways out of here. */
export function TrashRow({ item, folder, onGone }: { item: TrashItem; folder: string | null; onGone: () => void }) {
  const [asking, setAsking] = useState(false);
  const { restore, purge } = useRowActions(item, onGone);
  const lockId = useId();
  const words = WORDS[item.kind];
  const locked = item.delete_lock !== null;
  return (
    <li className="px-3.5 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-64 items-start gap-2.5">
          <Icon name={words.glyph} className="mt-1 shrink-0 text-muted" />
          <div className="min-w-0">
            <p className="text-title-card font-medium break-words text-ink">{item.title}</p>
            <p className="text-label text-muted">
              {t(words.kind)}
              {folder !== null && ` · ${folder}`}
              {' · '}
              {t(words.moved).replace('{when}', agoWords(item.trashed_at))}
            </p>
          </div>
        </div>
        <Buttons
          item={item}
          lockId={locked ? lockId : undefined}
          busy={restore.isPending || purge.isPending}
          restoring={restore.isPending}
          asking={asking}
          onRestore={() => restore.mutate(undefined)}
          onPurge={() => setAsking(true)}
        />
      </div>
      {item.delete_lock !== null && (
        <div id={lockId} className="ps-7">
          <LockLine className="mt-2">{t(`lock.delete.${item.delete_lock}`)}</LockLine>
        </div>
      )}
      <RequestError error={restore.error} />
      {asking && (
        <div className="mt-2.5">
          <ConfirmStrip
            question={t('trash.purge_question').replace('{name}', item.title)}
            detail={t(words.warning)}
            confirmLabel={t('trash.purge')}
            pending={purge.isPending}
            error={purge.error}
            onConfirm={() => purge.mutate(undefined)}
            onDismiss={() => setAsking(false)}
          />
        </div>
      )}
    </li>
  );
}
