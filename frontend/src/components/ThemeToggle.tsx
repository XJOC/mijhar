import { t } from '../i18n';
import { Icon } from './icons';
import { setTheme, useTheme } from './theme';

/** One button that switches between the dark and light themes and remembers the choice. */
export function ThemeToggle() {
  const theme = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={t(next === 'light' ? 'theme.to_light' : 'theme.to_dark')}
      title={t(next === 'light' ? 'theme.to_light' : 'theme.to_dark')}
      className="grid size-8 place-items-center rounded-sm text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel-2"
    >
      <Icon name={next === 'light' ? 'sun' : 'moon'} />
    </button>
  );
}
