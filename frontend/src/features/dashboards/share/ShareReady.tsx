import { useEffect, useRef, useState } from 'react';

import type { CreatedPublicLink } from '../../../api/types';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { buttonClass } from '../../../components/Button';
import { FilterChips } from '../../public/FilterChips';
import type { FrozenFilter } from '../../public/frozenFilters';
import { publicLinkUrl } from '../../public/linkUrl';
import { ShareIcon } from '../../public/shareIcons';

const COPIED_MS = 3000;

type CopyState = 'idle' | 'copied' | 'failed';

/** Copies `text`, and says so for three seconds: on the button, and in a line a screen reader announces. */
function useCopy(text: string) {
  const [state, setState] = useState<CopyState>('idle');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      // Insecure origins and denied permissions refuse; the field is still there to select by hand.
      setState('failed');
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), COPIED_MS);
  }
  return { state, copy };
}

interface ShareReadyProps {
  link: CreatedPublicLink;
  frozen: readonly FrozenFilter[];
  onDone: () => void;
}

/**
 * The one moment the link exists in clear: the server keeps a hash and shows
 * the token only in the reply that made it, so this is the only place to copy it.
 */
export function ShareReady({ link, frozen, onDone }: ShareReadyProps) {
  const url = publicLinkUrl(link.token);
  const { state, copy } = useCopy(url);
  const copied = state === 'copied';
  return (
    <>
      <p className="flex items-center gap-2 text-control font-semibold text-up">
        <Icon name="check" />
        {t('share.ready')}
      </p>
      <div className="flex gap-2 max-phone:flex-col">
        <input
          readOnly
          dir="ltr"
          value={url}
          aria-label={t('share.link_label')}
          onFocus={(event) => event.currentTarget.select()}
          className="min-h-control min-w-0 flex-1 rounded-sm border border-seam bg-bg px-2.5 font-mono text-mono-small text-ink max-phone:min-h-11"
        />
        <button data-autofocus type="button" onClick={() => void copy()} className={`${buttonClass('primary')} max-phone:h-11`}>
          {copied ? <Icon name="check" /> : <ShareIcon name="copy" />}
          {copied ? t('share.copied') : t('share.copy')}
        </button>
      </div>
      <p role="status" className={`text-label ${state === 'failed' ? 'text-down' : 'text-ink-2'}`}>
        {state === 'copied' && t('share.copied_status')}
        {state === 'failed' && t('share.copy_failed')}
      </p>
      <p className="flex items-start gap-2 rounded-md border border-warn/50 bg-warn/10 p-2.5 text-label text-ink">
        <Icon name="warn" size={16} className="mt-0.5 text-warn" />
        {t('share.once')}
      </p>
      <p className="text-label text-ink-2 text-pretty">{t('share.ready_note')}</p>
      <dl className="flex flex-wrap items-baseline gap-2 border-t border-seam pt-3 text-label">
        <dt className="text-muted">{t('share.frozen')}</dt>
        <dd className="flex flex-wrap gap-1.5">{frozen.length === 0 ? <span className="text-ink-2">{t('share.no_frozen')}</span> : <FilterChips filters={frozen} />}</dd>
      </dl>
      <div>
        <button type="button" onClick={onDone} className={`${buttonClass()} max-phone:h-11`}>
          {t('share.done')}
        </button>
      </div>
    </>
  );
}
