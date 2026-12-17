import { useState, type ReactNode } from 'react';

import { Button } from '../../../components/Button';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { readSettings, type Settings } from './api';

export type LocalProps = { projectId: number; settings: Settings; onSaved: () => void };
export const actionClass = 'min-h-11 h-auto! text-body! max-w-full whitespace-normal! py-2 [overflow-wrap:anywhere]';
type Action = () => Promise<unknown>;
export type Controls = {
  load: (action: Action) => void;
  confirm: (label: string, action: Action) => ReactNode;
};

type Props = LocalProps & { label: string; children: (controls: Controls) => ReactNode };

export function Removal(props: Props) {
  return <Disclosure key={`${props.projectId}:${props.settings.state}:${props.settings.revision}`} {...props} />;
}

function Disclosure({ projectId, settings, onSaved, label, children }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function run(action: Action, writing = false) {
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

  const confirm = (text: string, action: Action) => (
    <Button className={actionClass} variant="danger" onClick={() => void run(action, true)}>{text}</Button>
  );

  return (
    <div
      className="min-w-0 text-body text-ink [overflow-wrap:anywhere] max-phone:[&_:focus-visible]:scroll-mt-16 max-[320px]:[&_:focus-visible]:scroll-mt-28 max-phone:[&_:focus-visible]:scroll-mb-2"
      onFocus={({ target }) => {
        // Native focus scrolling can leave a partially visible button under the sticky header.
        if (target.matches(':focus-visible')) target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }}
    >
      <Button className={actionClass} disabled={busy} aria-expanded={open} onClick={() => setOpen(!open)}>
        {label}
      </Button>
      {open && (
        <fieldset disabled={busy} aria-busy={busy} className="mt-3 grid min-w-0 gap-3">
          {busy && <Skeleton lines={1} />}
          {failed ? (
            <div role="alert" className="grid gap-2">
              <p>{t('fieldRevoke.error')}</p>
              <Button className={actionClass} onClick={() => void run(refresh)}>{t('fieldRevoke.refresh')}</Button>
            </div>
          ) : children({ load: (action) => void run(action), confirm })}
          <Button className={actionClass} onClick={() => setOpen(false)}>{t('action.cancel')}</Button>
        </fieldset>
      )}
    </div>
  );
}
