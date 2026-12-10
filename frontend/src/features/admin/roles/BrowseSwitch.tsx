import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';

/** One database's browsing, on or off; the row beside it names the database. */
export function BrowseSwitch({ name, on, disabled = false, onToggle }: { name: string; on: boolean; disabled?: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={fill(t('roles.browse_name'), { name })}
      title={t('roles.browse_switch')}
      disabled={disabled}
      onClick={onToggle}
      className="group grid min-h-8 min-w-8 place-items-center disabled:opacity-60 max-phone:min-h-10 max-phone:min-w-11"
    >
      <span aria-hidden="true" className="relative h-4.5 w-7.5 rounded-full border border-seam-strong bg-bg transition-colors duration-150 ease-standard group-aria-checked:border-accent group-aria-checked:bg-accent">
        <span className="absolute start-0.5 top-0.5 size-3 rounded-full bg-muted transition-all duration-150 ease-standard group-aria-checked:start-3.5 group-aria-checked:bg-on-accent" />
      </span>
    </button>
  );
}
