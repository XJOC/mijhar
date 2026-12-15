import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Checkbox, inputClass, RequestError } from '../../components/form';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { issue, metric, options, revoke, type Options } from './api';
import { Review } from './Review';

function Secret({ token }: { token: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <p className="text-control text-ink-2">{t('assistant.config')}</p>
      <Button className="min-h-field" aria-expanded={visible} onClick={() => setVisible(!visible)}>
        {t(visible ? 'assistant.hide' : 'assistant.show')}
      </Button>
      {visible && <textarea dir="ltr" autoComplete="off" spellCheck={false} readOnly rows={6}
        aria-label={t('assistant.show')} className={`${inputClass} min-h-30 font-mono text-mono-small`}
        value={JSON.stringify({ origin: window.location.origin, token }, null, 2)}
        onFocus={e => e.currentTarget.select()} />}
    </>
  );
}

type Navigation = { back: () => void; close: () => void };

function Connect({ data, back, close }: Navigation & { data: Options }) {
  const [selected, select] = useState<number[]>([]);
  const [approved, approve] = useState(false);
  const [reviewing, review] = useState(false);
  const [linked, setLinked] = useState(data.linked);
  const create = useMutation({ mutationFn: () => issue(data.revision, selected), gcTime: 0, onSuccess: () => setLinked(true) });
  const remove = useMutation({
    mutationFn: revoke, gcTime: 0, onSuccess: () => {
      setLinked(false);
      create.reset();
      select([]);
      approve(false);
    },
  });
  const busy = create.isPending || remove.isPending;
  const ready = !busy && !create.data && approved && data.fields.some((field, i) => selected.includes(i) && metric(field));
  function toggle(i: number, checked: boolean) {
    approve(false);
    select(checked ? [...selected, i].sort((a, b) => a - b) : selected.filter(v => v !== i));
  }
  if (reviewing) return <Review back={() => review(false)} close={close} />;
  return (
    <Dialog title={t('assistant.link')} onClose={close} busy={busy} onSubmit={() => { if (ready) create.mutate(); }}
      actions={<>
        <Button disabled={busy} onClick={back}>{t('builder.back')}</Button>
        {linked && <Button variant="danger" disabled={busy} onClick={() => remove.mutate()}>{t('assistant.revoke')}</Button>}
        <Button disabled={busy} onClick={close}>{t('action.close')}</Button>
      </>}>
      {linked && <Button className="min-h-field" variant="primary" disabled={busy} onClick={() => review(true)}>{t('assistant.paste')}</Button>}
      {remove.isSuccess && !linked && <p role="status">{t('assistant.revoked')}</p>}
      {create.data ? <Secret token={create.data.token} /> :
        <fieldset className="grid gap-2.5" disabled={busy}>
          {linked && <p className="text-label text-warn">{t('assistant.linked')}</p>}
          <p className="text-control text-ink-2">{t('assistant.selection')}</p>
          {data.fields.map((f, i) => <Checkbox key={i} label={`${f.label} · ${t(`assistant.${f.operation}`)}`}
            checked={selected.includes(i)} onChange={checked => toggle(i, checked)} />)}
          <div className="border-t border-seam pt-2.5">
            <Checkbox label={t('assistant.allow')} checked={approved} onChange={approve} />
          </div>
          <Button type="submit" variant={linked ? 'secondary' : 'primary'} disabled={!ready}>{t('assistant.issue')}</Button>
        </fieldset>}
      {busy && <Skeleton lines={1} />}
      <RequestError error={create.error ?? remove.error} />
    </Dialog>
  );
}

export function Assistant({ back, close }: Navigation) {
  const query = useQuery({ queryKey: ['assistant-link'], queryFn: options, gcTime: 0, staleTime: 0 });
  if (query.data && !query.isFetching && !query.isError) {
    return <Connect data={query.data} back={back} close={close} />;
  }
  return (
    <Dialog title={t('assistant.link')} onClose={close} onSubmit={back}
      actions={<Button onClick={back}>{t('builder.back')}</Button>}>
      {query.isPending || query.isFetching ? <Skeleton lines={3} /> : <>
        {query.isError ? <RequestError error={query.error} /> : <p>{t('assistant.closed')}</p>}
        <Button onClick={() => void query.refetch()}>{t('action.retry')}</Button>
      </>}
    </Dialog>
  );
}
