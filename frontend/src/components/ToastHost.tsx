import { t } from '../i18n';
import { Icon } from './icons';
import { dismissToast, useToast } from './toast';

/** The line that confirms a change and, when it can be undone, offers to: ink on the page, so it is read before what is under it. */
export function ToastHost() {
  const toast = useToast();
  if (toast === null) {
    return null;
  }
  const { action } = toast;
  return (
    <div
      key={toast.id}
      role="status"
      className="fixed inset-x-0 bottom-6 z-40 mx-auto flex w-fit max-w-[min(520px,calc(100vw-32px))] items-center gap-3 rounded-md bg-ink py-1.5 ps-4.5 pe-2 text-control text-panel"
    >
      <span className="min-w-0 flex-1 text-pretty">{toast.text}</span>
      {action !== undefined && (
        <button
          type="button"
          onClick={() => {
            action.run();
            dismissToast();
          }}
          className="min-h-control shrink-0 px-2 font-semibold underline underline-offset-4"
        >
          {action.label}
        </button>
      )}
      <button type="button" aria-label={t('action.close')} onClick={dismissToast} className="grid size-control shrink-0 place-items-center rounded-sm opacity-75 hover:opacity-100">
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
