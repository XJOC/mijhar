import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { questionKeys } from '../../api/questions';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Checkbox, Field, inputClass, RequestError } from '../../components/form';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { CHART_TYPE_LABEL } from '../editor/chartTypes';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { preview, publish, readProposal, validName, type Preview, type ReviewRequest } from './api';

type Navigation = { back: () => void; close: () => void };

export function Approval({ request, result, back, close }: Navigation & { request: ReviewRequest; result: Preview }) {
  const [approved, approve] = useState(false);
  const save = useAdminMutation(() => publish(request, result.review_id), [WORKSPACE_TREE_KEY, questionKeys.all]);
  const ready = approved && !save.isPending && !save.isSuccess;
  if (save.isSuccess) {
    return (
      <Dialog title={request.title} onClose={close} onSubmit={close} actions={<Button onClick={close}>{t('action.close')}</Button>}>
        <p role="status">{t('assistant.published')}</p>
        <bdi>{result.folder.join(' / ')}</bdi>
      </Dialog>
    );
  }
  return (
    <Dialog title={t('assistant.review')} busy={save.isPending} onClose={close} onSubmit={() => { if (ready) save.mutate(); }}
      actions={<>
        <Button disabled={save.isPending} onClick={back}>{t('draft.back')}</Button>
        <Button disabled={!ready} type="submit" variant="primary">{t('assistant.publish')}</Button>
      </>}>
      <div className="grid min-w-0 gap-2 text-control [overflow-wrap:anywhere]">
        <h3 className="font-semibold"><bdi>{request.title}</bdi></h3>
        <p>{t('question.folder')} · <bdi>{result.folder.join(' / ')}</bdi></p>
        <p>{t('editor.database')} · <bdi>{result.database}</bdi></p>
        <p className="font-semibold text-warn">{t('assistant.audience')} · {result.viewers}</p>
        <p className="text-label text-muted">{t('assistant.private')}</p>
        {result.cards.map((card, i) => (
          <section className="min-w-0 rounded-md border border-seam p-2.5" key={i}>
            <h4><bdi>{card.title}</bdi> · {t(CHART_TYPE_LABEL[card.chart_type])}</h4>
            <pre className="mt-1.5 rounded-sm bg-bg p-2 font-mono text-mono-small whitespace-pre-wrap" dir="ltr">{card.sql}</pre>
          </section>
        ))}
        <Checkbox checked={approved} disabled={save.isPending} onChange={approve} label={t('assistant.confirm')} />
        {save.isPending && <Skeleton lines={1} />}
        <RequestError error={save.error} />
      </div>
    </Dialog>
  );
}

export function Review({ back, close }: Navigation) {
  const [title, setTitle] = useState('');
  const [raw, setRaw] = useState('');
  const check = useMutation({ mutationFn: preview, gcTime: 0 });
  const draft = readProposal(raw);
  const ready = draft !== null && validName(title) && !check.isPending;
  if (check.data && check.variables) {
    return <Approval request={check.variables} result={check.data} back={check.reset} close={close} />;
  }
  return (
    <Dialog title={t('assistant.paste')} onClose={close} busy={check.isPending}
      onSubmit={() => { if (ready) check.mutate({ title, draft }); }}
      actions={<>
        <Button disabled={check.isPending} onClick={back}>{t('builder.back')}</Button>
        <Button type="submit" variant="primary" disabled={!ready}>{t('draft.preview')}</Button>
      </>}>
      <p className="text-control text-ink-2">{t('assistant.paste_hint')}</p>
      <Field label={t('assistant.board')} error={title && !validName(title) ? 'assistant.invalid' : undefined}>
        {props => <input {...props} dir="auto" maxLength={48} disabled={check.isPending} className={inputClass} value={title}
          onChange={e => { setTitle(e.target.value); check.reset(); }} />}
      </Field>
      <Field label={t('draft.text')} error={raw && !draft ? 'assistant.bad' : undefined}>
        {props => <textarea {...props} dir="ltr" maxLength={8193} autoComplete="off" spellCheck={false} rows={7}
          className={`${inputClass} font-mono text-mono-small`} value={raw} disabled={check.isPending}
          onChange={e => { setRaw(e.target.value); check.reset(); }} />}
      </Field>
      {check.isPending && <Skeleton lines={2} />}
      <RequestError error={check.error} />
    </Dialog>
  );
}
