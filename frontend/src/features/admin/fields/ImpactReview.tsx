import { useState } from 'react';

import { Button } from '../../../components/Button';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import type { Draft, Settings } from './api';
import { ImpactList } from './ImpactList';
import { useFieldReview, type Review } from './useFieldReview';

type Props = {
  projectId: number;
  draft: Draft;
  settings: Settings;
  onBack: () => void;
  onSaved: () => void;
};

const action = 'h-auto! min-h-11 max-w-full whitespace-normal! py-2 text-body!';
const check = 'flex min-h-11 cursor-pointer items-start gap-3 py-2';

function Approval({ state, save }: { state: Settings['state']; save: Extract<Review, { status: 'ready' }>['save'] }) {
  const [losses, setLosses] = useState(false);
  const [schema, setSchema] = useState(false);
  const label = { legacy: 'fieldImpact.activate', protected: 'fieldImpact.save', suspended: 'fieldImpact.resume' } as const;
  return (
    <div className="grid gap-2 border-t border-seam pt-3">
      <p className="font-medium text-down">{t('fieldImpact.channels')}</p>
      <label className={check}>
        <input type="checkbox" className="mt-1 size-5 shrink-0 accent-accent" checked={losses}
          onChange={(event) => setLosses(event.target.checked)} />
        {t('fieldImpact.losses')}
      </label>
      <label className={check}>
        <input type="checkbox" className="mt-1 size-5 shrink-0 accent-accent" checked={schema}
          onChange={(event) => setSchema(event.target.checked)} />
        {t('fieldImpact.schema')}
      </label>
      <Button className={`${action} justify-self-start`} variant="primary" disabled={!losses || !schema}
        onClick={() => void save(losses, schema)}>
        {t(label[state])}
      </Button>
    </div>
  );
}

function Session({ projectId, draft, settings, onBack, onSaved }: Props) {
  const review = useFieldReview(projectId, draft, onSaved);
  return (
    <section className="grid min-w-0 gap-4 text-body text-ink [overflow-wrap:anywhere]">
      {review.status === 'loading' && <Skeleton />}
      {review.status === 'saving' && <p role="status">{t('fieldImpact.saving')}</p>}
      {review.status === 'failed' && (
        <p role="alert" className="text-down">{t(review.conflict ? 'fieldImpact.conflict' : 'fieldImpact.failed')}</p>
      )}
      {(review.status === 'more' || review.status === 'ready') && (
        <ImpactList impact={review.impact} settings={settings} draft={draft} offset={review.offset} />
      )}
      {review.status === 'ready' && <Approval state={settings.state} save={review.save} />}
      <div className="flex flex-wrap gap-3">
        {review.status === 'more' && (
          <Button className={action} variant="primary" onClick={() => void review.next()}>{t('fieldImpact.next')}</Button>
        )}
        {review.status === 'failed' && (
          <Button className={action} variant="primary" onClick={() => void review.retry()}>{t('fieldImpact.retry')}</Button>
        )}
        <Button className={action} disabled={review.status === 'saving'} onClick={onBack}>{t('fieldImpact.back')}</Button>
      </div>
    </section>
  );
}

export function ImpactReview(props: Props) {
  const { projectId, settings, draft } = props;
  const key = JSON.stringify([projectId, settings.state, settings.revision, draft]);
  return <Session key={key} {...props} />;
}
