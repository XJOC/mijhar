import { t } from '../i18n';
import { Button } from './Button';
import { Icon } from './icons';
import { dismissToast, useToast } from './toast';

/** The line that confirms a change and, when it can be undone, offers to. Flat like every surface (DESIGN.md, Elevation). */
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
      className="fixed inset-x-0 bottom-4 z-40 mx-auto flex w-fit max-w-[min(480px,calc(100vw-24px))] items-center gap-3 rounded-md border border-seam-strong bg-panel-2 py-2 pe-2 ps-3 text-control text-ink"
    >
      <Icon name="check" className="text-up" />
      <span className="min-w-0 flex-1 text-pretty">{toast.text}</span>
      {action !== undefined && (
        <Button
          onClick={() => {
            action.run();
            dismissToast();
          }}
        >
          {action.label}
        </Button>
      )}
      <button type="button" aria-label={t('action.close')} onClick={dismissToast} className="grid size-tool place-items-center rounded-sm text-muted hover:bg-panel hover:text-ink">
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
