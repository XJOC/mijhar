import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';

const DIALOG =
  'm-auto flex max-h-[85vh] w-full max-w-125 flex-col rounded-md border border-seam-strong bg-panel p-0 text-ink backdrop:backdrop-brightness-50 max-phone:mt-auto max-phone:mb-0 max-phone:max-h-[90vh] max-phone:max-w-none max-phone:rounded-t-sheet max-phone:rounded-b-none';

interface DialogProps {
  title: string;
  /** A request is out: Escape does nothing, so nobody misses its answer. */
  busy?: boolean;
  onClose: () => void;
  /** Enter in a field and the primary button. */
  onSubmit: () => void;
  /** The buttons, cancel first. */
  actions: ReactNode;
  children: ReactNode;
}

/**
 * A short task that needs a choice before anything changes: a modal with its
 * title, its body that scrolls when it must, and its buttons. A bottom sheet on
 * phones. Closing gives focus back to what opened it.
 */
export function Dialog({ title, busy = false, onClose, onSubmit, actions, children }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // A layout effect, so the dialog is closed while it is still on the page and the browser restores focus.
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) {
          onClose();
        }
      }}
      className={DIALOG}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
        className="flex min-h-0 flex-col"
      >
        <h2 id={titleId} className="px-4.5 pt-4.5 pb-2.5 text-title font-semibold text-balance">
          {title}
        </h2>
        <div className="flex min-h-0 flex-col gap-2.5 overflow-y-auto px-4.5 pb-3">{children}</div>
        {/* On a phone the primary is at the bottom, within the thumb's reach. */}
        <div className="flex justify-end gap-2 border-t border-seam px-4.5 py-3 max-phone:flex-col max-phone:[&>button]:h-11">{actions}</div>
      </form>
    </dialog>
  );
}
