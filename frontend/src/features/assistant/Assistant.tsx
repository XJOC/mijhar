import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Link } from 'react-router';

import { errorMessage, isForbidden } from '../../api/errors';
import { Button, buttonClass } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Checkbox, RequestError } from '../../components/form';
import { Icon } from '../../components/icons';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { issue, metric, options, revoke, type Grant, type Options } from './api';
import { PrivateFile } from './PrivateFile';
import { Review } from './Review';
import { supportedOrigin } from './setup';

const linkKey = ['assistant-link'];
const actionClass = 'min-h-11 h-auto! max-w-full whitespace-normal! py-1.5 text-body! [overflow-wrap:anywhere] aria-disabled:cursor-not-allowed aria-disabled:opacity-60';

function useStatus() {
  const query = useQuery({
    queryKey: linkKey, queryFn: ({ signal }) => options(signal), gcTime: 0,
    refetchOnMount: 'always', refetchInterval: q => q.state.data?.grant ? 15000 : false,
  });
  const { data, dataUpdatedAt, refetch } = query;
  const [elapsed, setElapsed] = useState<string>();
  const generation = data?.grant?.generation;
  const seconds = data?.grant?.remaining_seconds;
  useEffect(() => {
    if (!generation || !seconds) return;
    const timer = setTimeout(() => {
      setElapsed(generation);
      void refetch();
    }, dataUpdatedAt + seconds * 1000 - Date.now());
    return () => clearTimeout(timer);
  }, [generation, seconds, dataUpdatedAt, refetch]);

  const expired = data?.expired || (generation !== undefined && elapsed === generation);
  const active = expired || query.isError ? null : data?.grant ?? null;
  return { query, active, expired };
}

export function focusLinkResult(
  trigger: Pick<HTMLButtonElement, 'isConnected'> | null,
  result: Pick<HTMLElement, 'focus'> | null,
  focusLost: boolean,
) {
  if (trigger && !trigger.isConnected && focusLost) result?.focus();
}

function useLinkFocus(pending: boolean, delivering: boolean, expired: boolean) {
  const hadFile = useRef(false);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const resultRef = useRef<HTMLParagraphElement>(null);
  function remember(event: MouseEvent<HTMLButtonElement>) {
    trigger.current = document.activeElement === event.currentTarget ? event.currentTarget : null;
  }
  useLayoutEffect(() => {
    const fileExpired = hadFile.current && !delivering && expired;
    hadFile.current = delivering;
    if (fileExpired && resultRef.current) {
      trigger.current = null;
      resultRef.current.focus({ preventScroll: true });
      resultRef.current.scrollIntoView?.({ block: 'center' });
      return;
    }
    // A disabled button can lose focus before the request replaces it.
    if (!trigger.current || pending) return;
    focusLinkResult(trigger.current, resultRef.current, document.activeElement === document.body);
    trigger.current = null;
  });
  return { remember, resultRef };
}

function useLink() {
  const client = useQueryClient();
  const { query, active, expired } = useStatus();
  const { data, refetch } = query;
  // Only the creation view can consume the credential. Neither query nor mutation data gets it.
  const secret = useRef<string | null>(null);
  const remove = useMutation({
    mutationFn: revoke, gcTime: 0, onSuccess: async () => {
      await client.cancelQueries({ queryKey: linkKey });
      client.setQueryData<Options | null>(linkKey, old => old && { ...old, linked: false, expired: false, grant: null });
      void refetch();
    },
  });
  const create = useMutation({
    gcTime: 0, mutationFn: async (fields: number[]) => {
      if (!data) return;
      remove.reset();
      const issued = await issue(data.revision, fields);
      const current = await refetch();
      if (current.isSuccess && current.data?.grant?.generation === issued.generation) {
        secret.current = issued.token;
        return issued.generation;
      }
    },
  });
  const { data: issued, reset } = create;
  const delivering = !!active && active.generation === issued;
  useEffect(() => {
    if (!issued) return;
    if (!delivering) {
      secret.current = null;
      reset();
      return;
    }
    return () => { secret.current = null; };
  }, [delivering, issued, reset]);
  function take() {
    // A refetch can start before React renders its pending state.
    const state = client.getQueryState<Options | null>(linkKey);
    if (!issued || state?.fetchStatus !== 'idle' || state.status !== 'success' ||
      state.data?.expired || state.data?.grant?.generation !== issued) return null;
    const token = secret.current;
    secret.current = null;
    return token;
  }
  const focus = useLinkFocus(query.isFetching || remove.isPending, delivering, !!expired);
  function refresh(event: MouseEvent<HTMLButtonElement>) {
    if (query.isFetching) return;
    focus.remember(event);
    void refetch();
  }
  function cancel(event: MouseEvent<HTMLButtonElement>) {
    if (remove.isPending || create.isPending) return;
    focus.remember(event);
    remove.mutate();
  }
  return {
    query, create, remove, active, expired, delivering, take, refresh, cancel, resultRef: focus.resultRef,
    busy: create.isPending || remove.isPending,
  };
}

type LinkState = ReturnType<typeof useLink>;

function Countdown({ seconds, updated }: { seconds: number; updated: number }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const end = updated + seconds * 1000;
    const tick = () => setLeft(Math.max(0, Math.min(seconds, Math.ceil((end - Date.now()) / 1000))));
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [seconds, updated]);
  const clock = [Math.floor(left / 60), left % 60].map(n => String(n).padStart(2, '0')).join(':');
  return <span role="timer" dir="ltr" className="font-figure tabular-nums">{clock}</span>;
}

function Status({ link, grant, review }: { link: LinkState; grant: Grant; review: () => void }) {
  const { resultRef } = link;
  return (
    <div className="grid min-w-0 gap-2 text-body">
      <div className="flex flex-wrap items-center gap-2 font-semibold">
        <Icon name="clock" />
        {t('assistant.active')}
        <Countdown key={link.query.dataUpdatedAt} seconds={grant.remaining_seconds} updated={link.query.dataUpdatedAt} />
      </div>
      <p ref={resultRef} tabIndex={-1} role="status" className="text-ink-2">{t(grant.catalog_used ? 'assistant.used' : 'assistant.waiting')}</p>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-ink-2">
        <span id="assistant-shares" className="text-muted">{t('assistant.shares')}</span>
        <ul aria-labelledby="assistant-shares" className="contents">
          {grant.fields.map(i => {
            const field = link.query.data?.fields[i];
            return field && <li key={i}><bdi className="font-medium text-ink">{field.label}</bdi> · {t(`assistant.${field.operation}`)}</li>;
          })}
        </ul>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button className={actionClass} variant="primary" disabled={link.busy} onClick={review}>{t('assistant.paste')}</Button>
        <Button className={actionClass} disabled={link.busy} aria-disabled={link.query.isFetching} onClick={link.refresh}>
          <Icon name="refresh" />{t('widget.refresh')}
        </Button>
        <Button className={actionClass} variant="danger" aria-disabled={link.busy} onClick={link.cancel}>
          {t('assistant.revoke')}
        </Button>
      </div>
      <RequestError error={link.remove.error} />
    </div>
  );
}

function Selection({ link, data }: { link: LinkState; data: Options }) {
  const [selected, select] = useState<number[]>([]);
  const [approved, approve] = useState(false);
  const ready = approved && data.fields.some((field, i) => selected.includes(i) && metric(field));
  function toggle(i: number, checked: boolean) {
    approve(false);
    select(checked ? [...selected, i].sort((a, b) => a - b) : selected.filter(v => v !== i));
  }
  return (
    <fieldset className="grid min-w-0 gap-3 [&_label]:min-h-11 [&_label]:text-body [&_input]:shrink-0" disabled={link.busy}>
      <legend className="mb-2 text-title font-semibold">{t('assistant.scope')}</legend>
      {link.active && <p className="text-body text-warn">{t('assistant.linked')}</p>}
      <p className="text-body text-ink-2">{t('assistant.selection')}</p>
      <div className="grid min-w-0 gap-x-3 gap-y-2">
        {data.fields.map((f, i) => <Checkbox key={i} label={`${f.label} · ${t(`assistant.${f.operation}`)}`}
          checked={selected.includes(i)} onChange={checked => toggle(i, checked)} />)}
      </div>
      <div className="border-t border-seam pt-3">
        <Checkbox label={t('assistant.allow')} checked={approved} onChange={approve} />
      </div>
      <Button className={`${actionClass} phone:justify-self-start`} variant={link.active ? 'secondary' : 'primary'}
        disabled={!ready || link.busy} onClick={() => link.create.mutate(selected)}>{t('assistant.issue')}</Button>
      {link.busy && <Skeleton lines={1} />}
      <RequestError error={link.create.error} />
    </fieldset>
  );
}

/** No list of what may be shared: it could not be read, or sharing is off for the person's role. A link given before can still be cut. */
function Unavailable({ link, onLeave }: { link: LinkState; onLeave?: () => void }) {
  const { query, resultRef } = link;
  const me = useMe().data;
  const failed = query.isError && !isForbidden(query.error);
  // Nobody else can turn sharing on, so an admin is not told to ask one.
  const own = !failed && me?.role === 'admin' ? me.role_id : undefined;
  return (
    <div className="grid min-w-0 justify-items-start gap-3 text-body [overflow-wrap:anywhere]">
      {failed && <h2 className="flex items-center gap-2 text-title font-semibold"><Icon name="warn" className="text-down" />{t('assistant.failed')}</h2>}
      <p ref={link.remove.isSuccess ? undefined : resultRef} tabIndex={-1} role={failed ? undefined : 'status'}>
        {failed ? <span role="alert" className="text-ink-2">{errorMessage(query.error)}</span> : t(own === undefined ? 'assistant.closed' : 'assistant.closed_own')}
      </p>
      {link.remove.isSuccess && <p ref={resultRef} tabIndex={-1} role="status">{t('assistant.revoked')}</p>}
      <div className="flex flex-wrap gap-2">
        {own !== undefined && (
          <Link to={`/settings/people/roles/${String(own)}`} className={`${buttonClass('primary')} ${actionClass} no-underline`} onClick={onLeave}>{t('assistant.set_policy')}</Link>
        )}
        <Button className={actionClass} aria-disabled={query.isFetching} onClick={link.refresh}>{t('action.retry')}</Button>
        {!link.remove.isSuccess && (
          <Button className={actionClass} aria-disabled={link.busy} variant="danger-row" onClick={link.cancel}>{t('assistant.revoke')}</Button>
        )}
      </div>
      <RequestError error={link.remove.error} />
    </div>
  );
}

interface ContentProps {
  link: LinkState;
  setup?: ReactNode;
  review: () => void;
  /** Closes the dialog this stands in, once a link leads out of it. */
  onLeave?: () => void;
}

function Content({ link, setup, review, onLeave }: ContentProps) {
  const { query, active, resultRef } = link;
  const data = query.data;
  if (query.isPending) return <Skeleton lines={6} />;
  if (!data || query.isError) return <Unavailable link={link} onLeave={onLeave} />;
  const supported = typeof window === 'undefined' || supportedOrigin(window.location);
  const selection = <Selection key={data.revision + (active?.generation ?? '')} link={link} data={data} />;
  return (
    <div className="grid min-w-0 divide-y divide-seam [overflow-wrap:anywhere] [&>*]:py-4 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0">
      {active ? <Status link={link} grant={active} review={review} /> :
        <p ref={resultRef} tabIndex={-1} className="text-body text-ink-2" role="status">
          {t(link.expired ? 'assistant.expired' :
            link.remove.isSuccess ? 'assistant.revoked' : 'assistant.inactive')}
        </p>}
      {setup}
      {!supported ? <p role="alert" className="text-body text-warn">{t('assistant.unsupported')}</p> :
        active ? (
          <details key={active.generation}>
            <summary className="min-h-11 cursor-pointer py-2.5 text-body font-medium">{t('assistant.replace')}</summary>
            {selection}
          </details>
        ) : <div>{selection}</div>}
    </div>
  );
}

type Navigation = { back: () => void; close: () => void };

export function Assistant(props: Navigation | { children: ReactNode }) {
  const navigation = 'back' in props ? props : undefined;
  const link = useLink();
  const [reviewing, review] = useState<string>();
  const open = () => review(link.active?.generation);
  const end = () => review(undefined);
  const dialog = link.delivering ? (
    <PrivateFile key={link.create.data} checking={link.query.fetchStatus !== 'idle'} actionClass={actionClass}
      reset={link.create.reset} take={link.take} cancel={link.cancel} />
  ) : reviewing && reviewing === link.active?.generation
    ? <Review key={reviewing} back={end} close={navigation?.close ?? end} /> : null;
  if ('children' in props) return <><Content link={link} setup={props.children} review={open} />{dialog}</>;
  const { back, close } = props;
  return dialog ?? (
    <Dialog title={t('assistant.link')} onClose={close} busy={link.busy} onSubmit={() => undefined}
      actions={<>
        <Button className={actionClass} disabled={link.busy} onClick={back}>{t('builder.back')}</Button>
        <Button className={actionClass} disabled={link.busy} onClick={close}>{t('action.close')}</Button>
      </>}>
      <Content link={link} review={open} onLeave={close} />
    </Dialog>
  );
}
