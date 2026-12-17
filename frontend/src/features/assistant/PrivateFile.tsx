import { useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';

import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { inputClass } from '../../components/form';
import { t } from '../../i18n';

function usePrivateField(checking: boolean, reset: () => void, take: () => string | null) {
  const [visible, show] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  // Keep the open file out of the DOM during checks without consuming another reveal.
  const withheld = useRef('');
  useLayoutEffect(() => {
    const area = field.current;
    if (!area || !visible) return;
    if (checking) {
      withheld.current = area.value;
      area.value = '';
      area.scrollTop = 0;
    } else if (withheld.current) {
      area.value = withheld.current;
      withheld.current = '';
      if (document.activeElement === area) area.select();
    }
  }, [checking, visible]);
  useLayoutEffect(() => {
    const area = field.current;
    function clear() {
      withheld.current = '';
      if (area) area.value = '';
    }
    function leave() {
      clear();
      reset();
    }
    window.addEventListener('pagehide', leave);
    return () => { clear(); window.removeEventListener('pagehide', leave); };
  }, [reset]);
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const control = visible ? field.current : button.current;
    control?.focus({ preventScroll: true });
    control?.scrollIntoView?.({ block: 'center' });
  }, [visible]);
  function reveal() {
    if (checking || !field.current) return;
    const token = take();
    if (!token) return;
    field.current.value = JSON.stringify({ origin: window.location.origin, token }, null, 2);
    show(true);
  }
  return { button, field, visible, reveal };
}

type FileProps = {
  checking: boolean;
  actionClass: string;
  reset: () => void;
  take: () => string | null;
  cancel: (event: MouseEvent<HTMLButtonElement>) => void;
};

export function PrivateFile({ checking, actionClass, reset, take, cancel }: FileProps) {
  const warningId = useId();
  const storageId = useId();
  const { button, field, visible, reveal } = usePrivateField(checking, reset, take);
  return (
    <Dialog title={t('assistant.file')} onClose={reset} onSubmit={reset}
      actions={<>
        <Button className={actionClass} variant="danger" onClick={event => { cancel(event); reset(); }}>{t('assistant.revoke')}</Button>
        <Button className={actionClass} onClick={reset}>{t(visible ? 'assistant.hide' : 'action.close')}</Button>
      </>}>
      <p id={warningId} className="text-body text-ink-2">{t('assistant.config')}</p>
      <p id={storageId} className="text-body text-ink-2">{t('assistant.private_file')}</p>
      {!visible && (
        <Button ref={button} variant="primary" className={`${actionClass} shrink-0 max-[256px]:min-h-20!`}
          aria-describedby={`${warningId} ${storageId}`} aria-disabled={checking} onClick={reveal}>
          {t(checking ? 'assistant.checking' : 'assistant.show')}
        </Button>
      )}
      <textarea ref={field} hidden={!visible} dir={checking ? undefined : 'ltr'} autoComplete="off" spellCheck={false} readOnly rows={6}
        aria-busy={checking} placeholder={checking ? t('assistant.checking') : undefined}
        aria-label={t('assistant.file')} className={`${inputClass} h-[min(12rem,26dvh)] shrink-0 resize-none overflow-y-auto text-body! ${checking ? '' : 'font-mono'}`}
        onFocus={e => e.currentTarget.select()} />
    </Dialog>
  );
}
