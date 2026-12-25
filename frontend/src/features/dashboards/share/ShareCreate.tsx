import { useState } from 'react';

import { ApiError } from '../../../api/client';
import { codeMessage } from '../../../api/errors';
import { Button, buttonClass, WAITING } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { ShareIcon } from '../../public/shareIcons';
import { exposureLines, type Exposure } from './exposure';

/** The amber block: the words say what opens, so colour is never the only sign (DESIGN.md, Colors). */
function Warning({ found }: { found: Exposure }) {
  const lines = exposureLines(found);
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-warn/50 bg-warn/10 p-3 text-label text-ink-2">
      <h3 className="flex items-center gap-1.5 text-control font-semibold text-ink">
        <Icon name="warn" size={16} className="text-warn" />
        {t('share.warn_title')}
      </h3>
      <p className="text-pretty">
        {lines.sees} {lines.tables} <b className="font-semibold text-ink">{lines.sources}</b>
      </p>
      <p className="text-pretty">{t('share.live')}</p>
    </div>
  );
}

/** What the visitor gets, as three short lines (docs/design/share.md, "What the visitor sees"). */
function VisitorSees() {
  const item = 'flex items-start gap-2';
  const glyph = 'mt-1 text-muted';
  return (
    <ul aria-label={t('share.sees_label')} className="flex flex-col gap-1.5 text-label text-ink-2">
      <li className={item}>
        <ShareIcon name="eye" size={16} className={glyph} />
        <span className="text-pretty">{t('share.sees_board')}</span>
      </li>
      <li className={item}>
        <Icon name="lock" size={16} className={glyph} />
        <span className="text-pretty">{t('share.sees_filters')}</span>
      </li>
      <li className={item}>
        <Icon name="info" size={16} className={glyph} />
        <span className="text-pretty">{t('share.sees_nothing')}</span>
      </li>
    </ul>
  );
}

function Failure({ error }: { error: unknown }) {
  const limit = error instanceof ApiError && error.code === 'public_link_limit';
  return (
    <div role="alert" className="flex flex-col gap-1 rounded-md border border-down-line bg-down-wash p-3 text-label text-ink-2">
      <h3 className="flex items-center gap-1.5 text-control font-semibold text-ink">
        <Icon name="warn" size={16} className="text-down" />
        {t('share.create_failed_title')}
      </h3>
      <p>{limit ? codeMessage('public_link_limit') : t('share.create_failed_text')}</p>
    </div>
  );
}

interface ShareCreateProps {
  found: Exposure;
  pending: boolean;
  error: unknown;
  onCreate: () => void;
  onCancel: () => void;
}

/**
 * The body that makes a link. The box starts empty every time the body opens
 * (it is state of this component, which closing the panel throws away), and the
 * primary action stays off until it is ticked, with the sentence that says why.
 */
export function ShareCreate({ found, pending, error, onCreate, onCancel }: ShareCreateProps) {
  const [ticked, setTicked] = useState(false);
  if (found.queries === 0) {
    return (
      <>
        <p className="text-label text-ink-2">{t('share.no_query')}</p>
        <div className="flex gap-2">
          <Button variant="primary" disabled>
            {t('share.create')}
          </Button>
          <Button data-autofocus onClick={onCancel}>
            {t('share.cancel')}
          </Button>
        </div>
      </>
    );
  }
  return (
    <>
      {error !== null && error !== undefined && <Failure error={error} />}
      <Warning found={found} />
      <VisitorSees />
      <label className="flex items-start gap-2.5 text-control text-ink max-phone:min-h-11">
        <input data-autofocus type="checkbox" checked={ticked} onChange={(event) => setTicked(event.target.checked)} className="mt-0.5 size-4 shrink-0 accent-accent max-phone:size-5" />
        <span>{t('share.confirm')}</span>
      </label>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2 max-phone:flex-col-reverse max-phone:items-stretch">
          <button type="button" disabled={!ticked} aria-disabled={pending} onClick={() => { if (!pending) onCreate(); }} className={`${buttonClass('primary')} ${WAITING}`}>
            {pending ? t('share.creating') : t('share.create')}
          </button>
          <button type="button" onClick={onCancel} className={buttonClass()}>
            {t('share.cancel')}
          </button>
        </div>
        {!ticked && <p className="text-label text-muted">{t('share.check_first')}</p>}
      </div>
    </>
  );
}
