import { useEffect, useId, useRef, useState } from 'react';

/**
 * The phone drawer. It remembers the page it was opened on, so following any
 * link closes it without an effect watching the route. Focus goes to the
 * current item of the sidebar when it opens and back to the menu button when it
 * closes by Escape or its close button.
 */
export function useDrawer(pageKey: string) {
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = openedOn === pageKey;
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);

  function close() {
    setOpenedOn(null);
    button.current?.focus();
  }

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const drawer = document.getElementById(id);
    const current = drawer?.querySelector<HTMLElement>('[aria-current="page"]') ?? drawer?.querySelector<HTMLElement>('a');
    current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenedOn(null);
        button.current?.focus();
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [open, id]);

  return { open, id, button, close, toggle: () => setOpenedOn(open ? null : pageKey), dismiss: () => setOpenedOn(null) };
}
