import { useState, type ReactNode } from 'react';

import { Button, WAITING } from '../../../components/Button';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { readSettings, type Settings } from './api';

export type LocalProps = { projectId: number; settings: Settings; onSaved: () => void };
/** A long answer wraps on a phone instead of running out of its box. */
export const WRAPS = 'h-auto! min-h-control max-w-full py-1.5 whitespace-normal! wrap-anywhere';
type Action = () => Promise<unknown>;
export type Controls = {
  load: (action: Action) => void;
  confirm: (label: string, action: Action) => ReactNode;
};

type Props = LocalProps & {
  /** The button that starts it. */
  label: string;
  /** What it does and when it is due, under the button until the question says it in full. */
  hint: string;
  /** One of the rows of a list, whose taking-away button has no frame. */
  row?: boolean;
  children: (controls: Controls) => ReactNode;
};

export function Removal(props: Props) {
  return <Disclosure key={`${props.projectId}:${props.settings.state}:${props.settings.revision}`} {...props} />;
}

/** One question that takes something away: whether it is open, waits for the server or lost its answer. */
function useQuestion({ projectId, settings, onSaved }: LocalProps) {
  const [open, setOpen] = useState(false);
  /** The question was left: the button is there again, and the focus goes back to it. */
  const [left, setLeft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function run(action: Action, writing = false) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch {
      setFailed(true);
      setBusy(false);
      return;
    }
    if (writing) {
      onSaved();
      return;
    }
    setFailed(false);
    setBusy(false);
  }

  // A lost response can mean a successful write. Never replay it on retry.
  async function refresh() {
    const current = await readSettings(projectId);
    if (current.revision !== settings.revision || current.state !== settings.state) {
      setOpen(false);
      onSaved();
    }
  }

  function leave() {
    if (busy) return;
    setLeft(true);
    setOpen(false);
  }

  return { open, left, busy, failed, run, refresh, leave, ask: () => setOpen(true) };
}

function Disclosure({ projectId, settings, onSaved, label, hint, row = false, children }: Props) {
  const { open, left, busy, failed, run, refresh, leave, ask } = useQuestion({ projectId, settings, onSaved });

  const confirm = (text: string, action: Action) => (
    <Button className={`${WRAPS} ${WAITING}`} variant="danger" aria-disabled={busy} onClick={() => void run(action, true)}>{text}</Button>
  );

  return (
    <div
      className="min-w-0 text-control text-ink wrap-anywhere max-phone:[&_:focus-visible]:scroll-mt-16 max-[320px]:[&_:focus-visible]:scroll-mt-28 max-phone:[&_:focus-visible]:scroll-mb-2"
      onFocus={({ target }) => {
        // Native focus scrolling can leave a partially visible button under the sticky header.
        if (target.matches(':focus-visible')) target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }}
    >
      {!open ? (
        <>
          <Button className={`${WRAPS} ${row ? '-ms-3.5' : ''}`} variant={row ? 'danger-row' : 'danger'} autoFocus={left} onClick={ask}>{label}</Button>
          <p className={`max-w-[88ch] text-label text-muted text-pretty ${row ? '' : 'mt-1.5'}`}>{hint}</p>
        </>
      ) : (
        <div
          role="group" aria-label={label} aria-busy={busy}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            leave();
          }}
          className="flex min-w-0 flex-wrap items-center gap-2.5 rounded-md border border-down-line p-3.5 [&>:not(button)]:basis-full"
        >
          {busy && <Skeleton lines={1} />}
          {failed ? (
            <div role="alert" className="grid justify-items-start gap-2">
              <p>{t('fieldRevoke.error')}</p>
              <Button autoFocus className={`${WRAPS} ${WAITING}`} aria-disabled={busy} onClick={() => void run(refresh)}>{t('fieldRevoke.refresh')}</Button>
            </div>
          ) : children({ load: (action) => void run(action), confirm })}
          {/* The question takes the place of the button that was pressed, so the focus moves to its safe answer. */}
          <Button autoFocus className={WAITING} aria-disabled={busy} onClick={leave}>{t('action.cancel')}</Button>
        </div>
      )}
    </div>
  );
}
