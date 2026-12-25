import { useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import { Link, useSearchParams } from 'react-router';

import { ApiError } from '../../../api/client';
import { Button, buttonClass } from '../../../components/Button';
import { Field, inputClass } from '../../../components/form';
import { Icon } from '../../../components/icons';
import { Skeleton } from '../../../components/Skeleton';
import { t, type MessageKey } from '../../../i18n';
import { WORKSPACE_TREE_KEY } from '../../workspace/useWorkspaceTree';
import { LayoutFile } from './LayoutFile';
import { LayoutReview } from './LayoutReview';
import { apply, number, preview, type Plan, type Review } from './layouts';

const PAGE = '/settings/metabase-layouts';

function LiveConnection({ id, onReview }: { id: number | null; onReview: (items: Review[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey>();
  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const key = form.elements.namedItem('key');
    if (key instanceof HTMLInputElement) key.value = '';
    setBusy(true);
    setError(undefined);
    try {
      const result = await preview(String(data.get('url')).trim(), String(data.get('key')).trim(), id);
      if (result && 'items' in result) onReview(result.items);
      else setError(result ? `layouts.${result.error}` : 'layouts.connection');
    } catch {
      setError('layouts.connection');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="flex max-w-2xl flex-col gap-4" onSubmit={(event) => void submit(event)} autoComplete="off">
      <Field label={t(id === null ? 'layouts.url' : 'layouts.board_url')} hint={t(id === null ? 'layouts.url_hint' : 'layouts.one_hint')}>
        {(props) => <input {...props} required type="url" name="url" dir="ltr" placeholder="https://metabase.example.com" disabled={busy} className={inputClass} />}
      </Field>
      <Field label={t('layouts.key')} hint={t('layouts.key_hint')}>
        {(props) => <input {...props} required type="password" name="key" dir="ltr" autoComplete="off" maxLength={512} disabled={busy} className={inputClass} />}
      </Field>
      {error && <p role="alert" className="text-control text-down">{t(error)}</p>}
      {busy ? <div role="status" className="text-control">{t('layouts.loading')}<Skeleton lines={3} /></div> : (
        <Button variant="primary" type="submit" className="self-start">{t(error ? 'action.retry' : 'layouts.preview')}</Button>
      )}
    </form>
  );
}

function Connection({ id, onReview }: { id: number | null; onReview: (items: Review[]) => void }) {
  const [reading, setReading] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-seam pb-3">
        <h2 className="flex items-center gap-2 font-semibold"><Icon name="grid" />{t(id === null ? 'layouts.switch' : 'layouts.single')}</h2>
        {id !== null && !reading && <Link className="text-control text-accent-text hover:underline" to={PAGE}>{t('layouts.switch')}</Link>}
      </div>
      <LayoutFile id={id} onReview={onReview} onBusy={setReading} />
      <p className="max-w-2xl text-label text-muted">{t('layouts.rules')}</p>
      {!reading && (
        <details className="border-t border-seam pt-3">
          <summary className="min-h-control cursor-pointer py-2 text-control font-medium text-accent-text">{t('layouts.live')}</summary>
          <div className="pt-3"><LiveConnection id={id} onReview={onReview} /></div>
        </details>
      )}
    </div>
  );
}

function Match({ id }: { id: number | null }) {
  const client = useQueryClient();
  const [items, setItems] = useState<Review[]>();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<number>();
  const [error, setError] = useState<MessageKey>();
  function reset() {
    setItems(undefined);
    setError(undefined);
    setSaved(undefined);
  }
  async function save(plans: Plan[]) {
    if (saving || plans.length === 0) return;
    setSaving(true);
    try {
      await apply(plans);
      setSaved(plans.length);
      void client.invalidateQueries({ queryKey: ['dashboards'] });
      void client.invalidateQueries({ queryKey: WORKSPACE_TREE_KEY });
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 409 ? 'layouts.conflict' : 'layouts.failed');
    } finally {
      setSaving(false);
    }
  }
  if (items === undefined) return <Connection id={id} onReview={setItems} />;
  if (error || saved !== undefined) {
    return (
      <div className="flex flex-col items-start gap-4">
        {error ? <p role="alert" className="text-down">{t(error)}</p> : (
          <p role="status" className="text-up">{t('layouts.done').replace('{count}', number(saved ?? 0))}</p>
        )}
        <div className="flex flex-wrap gap-2">
          {id !== null && <Link to={`/dashboards/${String(id)}`} className={buttonClass('primary')}>{t('layouts.open')}</Link>}
          <Button onClick={reset}>{t('layouts.again')}</Button>
        </div>
      </div>
    );
  }
  return <LayoutReview items={items} saving={saving} onReset={reset} onApply={(plans) => void save(plans)} />;
}

export default function MetabaseLayoutsPage() {
  const [params] = useSearchParams();
  const id = params.has('dashboard') ? Number(params.get('dashboard')) : null;
  return (
    <section className="flex min-w-0 max-w-5xl flex-col gap-6">
      <div>
        <h1 className="page-title">{t('layouts.title')}</h1>
        <p className="mt-1 max-w-2xl text-control text-pretty text-muted">{t('layouts.desc')}</p>
      </div>
      {id !== null && (!Number.isSafeInteger(id) || id < 1)
        ? <Link className="text-accent-text" to={PAGE}>{t('layouts.switch')}</Link>
        : <div className="rounded-sheet bg-panel p-5 max-phone:p-4"><Match key={id ?? 'all'} id={id} /></div>}
    </section>
  );
}
