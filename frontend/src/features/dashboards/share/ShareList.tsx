import { useState } from 'react';
import { Link } from 'react-router';

import type { PublicLink } from '../../../api/types';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { buttonClass } from '../../../components/Button';
import { FilterChips } from '../../public/FilterChips';
import { frozenFilters } from '../../public/frozenFilters';
import { madeBy } from '../../public/linkMaker';
import { ageWords, clockWords, dayWords, parseServerTime } from '../../public/linkTime';
import { RevokeConfirm } from '../../public/RevokeConfirm';
import { useNow } from '../../public/useNow';
import { useRevoke } from '../../public/useRevoke';
import { fill } from '../drill';

const REVOKE_BUTTON =
  'inline-flex h-control items-center rounded-sm px-2.5 text-control font-medium text-down transition-colors duration-150 ease-standard hover:bg-down-wash max-phone:h-10';

interface RowProps {
  link: PublicLink;
  labelOf: (name: string) => string;
  onRevoked: () => void;
}

/** One link of this dashboard. It has no address to copy or open: the server keeps only a hash of the token. */
function LinkRow({ link, labelOf, onRevoked }: RowProps) {
  const now = useNow();
  const revoke = useRevoke(link.id, onRevoked);
  const frozen = frozenFilters(link.filters, labelOf);
  const created = dayWords(parseServerTime(link.created_at), now);
  const opened = link.last_opened_at === null ? t('share.row_never') : fill(t('share.row_opened'), { when: ageWords(parseServerTime(link.last_opened_at), now) });
  return (
    <div className={`grid transition-[grid-template-rows,opacity] duration-160 ease-standard motion-reduce:transition-none ${revoke.leaving ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr]'}`}>
      <div className="min-h-0 overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-seam py-3 first:pt-0">
          <div className="flex flex-wrap gap-1.5">{frozen.length === 0 ? <span className="text-label text-muted">{t('share.no_frozen')}</span> : <FilterChips filters={frozen} />}</div>
          <p className="text-label text-muted">
            {fill(t('share.row_by'), { name: madeBy(link), date: created })} <span className="font-figure text-figure-small">{clockWords(parseServerTime(link.created_at))}</span> · {opened}
          </p>
          {revoke.asking ? (
            <RevokeConfirm pending={revoke.pending} failed={revoke.failed} onConfirm={revoke.confirm} onUndo={revoke.undo} />
          ) : (
            <div>
              <button
                type="button"
                aria-label={fill(t('share.revoke_label'), { name: madeBy(link), date: created })}
                onClick={revoke.ask}
                className={REVOKE_BUTTON}
              >
                {t('share.revoke')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface ShareListProps {
  links: readonly PublicLink[];
  labelOf: (name: string) => string;
  onNew: () => void;
}

/** The dashboard's links: who made each, how it is fixed, and a way to revoke it; then a new one, and the Admin list. */
export function ShareList({ links, labelOf, onNew }: ShareListProps) {
  const [revoked, setRevoked] = useState(false);
  return (
    <>
      <p role="status" className="text-label text-up empty:hidden">
        {revoked && t('share.revoked')}
      </p>
      <div className="flex flex-col">
        {links.map((link) => (
          <LinkRow key={link.id} link={link} labelOf={labelOf} onRevoked={() => setRevoked(true)} />
        ))}
      </div>
      <div className="flex flex-col items-start gap-3">
        <button data-autofocus type="button" onClick={onNew} className={`${buttonClass()} max-phone:h-11`}>
          <Icon name="link" />
          {t('share.new')}
        </button>
        <Link to="/settings/public-links" className="text-label text-accent-text max-phone:py-2.5">
          {t('share.all_links')}
        </Link>
      </div>
    </>
  );
}
