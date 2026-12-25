import { useEffect, useRef, useState } from 'react';

import { Button, WAITING } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { useMe } from '../../auth/useMe';
import { RowsLoading } from '../RowsLoading';
import type { Draft, Settings } from './api';
import { ImpactList } from './ImpactList';
import { useNames } from './names';
import { WRAPS } from './Removal';
import { Tick } from './Tick';
import { useFieldReview, type Review } from './useFieldReview';

type Props = {
  projectId: number;
  draft: Draft;
  settings: Settings;
  onBack: () => void;
  onSaved: () => void;
};

const CONFIRM = { legacy: 'fieldImpact.activate', protected: 'fieldImpact.save', suspended: 'fieldImpact.resume' } as const;

interface ApprovalProps {
  state: Settings['state'];
  save: Extract<Review, { status: 'ready' }>['save'];
  onBack: () => void;
}

/** The end of the list: what cannot be taken back, the two things to agree to, and the save that waits for both. */
function Approval({ state, save, onBack }: ApprovalProps) {
  const [losses, setLosses] = useState(false);
  const [schema, setSchema] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  const agreed = losses && schema;
  return (
    <div ref={form} className="grid gap-1 rounded-sheet bg-panel px-5 py-4 max-phone:px-4">
      <p className="mb-1 flex max-w-[78ch] items-start gap-2 text-pretty text-down">
        <Icon name="warn" className="mt-0.75 shrink-0" />
        <span>{t('fieldImpact.channels')}</span>
      </p>
      <Tick checked={losses} wanted={!losses} onChange={setLosses}>{t('fieldImpact.losses')}</Tick>
      <Tick checked={schema} wanted={!schema} onChange={setSchema}>{t('fieldImpact.schema')}</Tick>
      <div className="mt-2 flex flex-wrap gap-2.5">
        <Button
          className={`${WRAPS} ${WAITING}`} variant="primary" aria-disabled={!agreed}
          onClick={() => agreed ? void save(losses, schema) : form.current?.querySelector<HTMLElement>('[data-wanted]')?.focus()}
        >
          {t(CONFIRM[state])}
        </Button>
        <Button className={WRAPS} onClick={onBack}>{t('fieldImpact.back')}</Button>
      </div>
    </div>
  );
}

/** What stands instead of the list when it cannot be shown or was answered with no. */
function Failed({ conflict, retry, onBack }: { conflict: boolean; retry: () => Promise<void>; onBack: () => void }) {
  return (
    <div role="alert" className="grid justify-items-start gap-3 rounded-sheet bg-panel px-5 py-7 max-phone:px-4">
      <p className="flex items-start gap-2 text-pretty">
        <Icon name="warn" className="mt-0.75 shrink-0 text-down" />
        <span>{t(conflict ? 'fieldImpact.conflict' : 'fieldImpact.failed')}</span>
      </p>
      <div className="flex flex-wrap gap-2.5">
        <Button autoFocus className={WRAPS} variant="primary" onClick={() => void retry()}>{t('fieldImpact.retry')}</Button>
        <Button className={WRAPS} onClick={onBack}>{t('fieldImpact.back')}</Button>
      </div>
    </div>
  );
}

function Session({ projectId, draft, settings, onBack, onSaved }: Props) {
  const review = useFieldReview(projectId, draft, onSaved);
  const me = useMe();
  const names = useNames(projectId);
  const section = useRef<HTMLElement>(null);
  // The button that led here is gone; the list takes the focus itself once it is read.
  useEffect(() => section.current?.focus({ preventScroll: true }), []);
  return (
    <section ref={section} tabIndex={-1} aria-label={t('fieldPage.preview')} className="grid min-w-0 gap-4 text-control wrap-anywhere text-ink outline-none">
      {review.status === 'loading' && (
        <>
          <RowsLoading />
          <Button className="justify-self-start" onClick={onBack}>{t('fieldImpact.back')}</Button>
        </>
      )}
      {review.status === 'saving' && <p role="status">{t('fieldImpact.saving')}</p>}
      {review.status === 'failed' && <Failed conflict={review.conflict} retry={review.retry} onBack={onBack} />}
      {review.status === 'ready' && (
        <>
          <ImpactList items={review.items} settings={settings} draft={draft} adminRole={me.data?.role_id} names={names} />
          <Approval state={settings.state} save={review.save} onBack={onBack} />
        </>
      )}
    </section>
  );
}

export function ImpactReview(props: Props) {
  const { projectId, settings, draft } = props;
  const key = JSON.stringify([projectId, settings.state, settings.revision, draft]);
  return <Session key={key} {...props} />;
}
