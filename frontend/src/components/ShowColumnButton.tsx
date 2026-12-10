import { useShell } from '../features/workspace/shell';
import { t } from '../i18n';
import { Icon } from './icons';

/**
 * "إظهار القائمة": starts the breadcrumb of a work page whose column the
 * person hid. It draws nothing otherwise, and not on phones, where the column
 * lives in the drawer.
 */
export function ShowColumnButton() {
  const { showColumn } = useShell();
  if (showColumn === null) {
    return null;
  }
  return (
    <button
      type="button"
      aria-label={t('column.show')}
      title={t('column.show')}
      onClick={showColumn}
      className="grid size-tool place-items-center rounded-sm text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink max-phone:hidden"
    >
      <Icon name="panelStart" className="ltr:-scale-x-100" />
    </button>
  );
}
