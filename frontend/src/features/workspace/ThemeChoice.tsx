import { useEffect, useId, useRef, type KeyboardEvent } from 'react';

import { setThemeChoice, useThemeChoice, type ThemeChoice as Choice } from '../../components/theme';
import { t, type MessageKey } from '../../i18n';

const OPTIONS: ReadonlyArray<{ value: Choice; label: MessageKey }> = [
  { value: 'dark', label: 'theme.dark' },
  { value: 'light', label: 'theme.light' },
  { value: 'auto', label: 'theme.auto' },
];

/** Where an arrow key goes from `index`: along the row (mirrored in rtl) or up and down. */
function target(key: string, index: number): number | null {
  const rtl = document.documentElement.dir === 'rtl';
  if (key === 'ArrowDown' || key === (rtl ? 'ArrowLeft' : 'ArrowRight')) {
    return (index + 1) % OPTIONS.length;
  }
  if (key === 'ArrowUp' || key === (rtl ? 'ArrowRight' : 'ArrowLeft')) {
    return (index + OPTIONS.length - 1) % OPTIONS.length;
  }
  return null;
}

/**
 * "المظهر" as a three-way segmented control: dark, light, or auto, which
 * follows the device. Focus enters on the checked option when the menu opens.
 */
export function ThemeChoice() {
  const choice = useThemeChoice();
  const checked = useRef<HTMLButtonElement>(null);
  const group = useRef<HTMLDivElement>(null);
  const labelId = useId();

  useEffect(() => {
    checked.current?.focus();
  }, []);

  function onKeyDown(event: KeyboardEvent, index: number) {
    const next = target(event.key, index);
    const option = next === null ? undefined : OPTIONS[next];
    if (option !== undefined) {
      event.preventDefault();
      setThemeChoice(option.value);
      // The newly checked option is the one that can be tabbed to, so focus follows it.
      requestAnimationFrame(() => group.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus());
    }
  }

  return (
    <div className="px-2.5 pt-1 pb-2.5">
      <span id={labelId} className="mb-1.5 block text-label text-muted">
        {t('theme.label')}
      </span>
      <div ref={group} role="radiogroup" aria-labelledby={labelId} className="flex gap-0.5 rounded-md border border-seam bg-bg p-0.75">
        {OPTIONS.map((option, index) => {
          const on = option.value === choice;
          return (
            <button
              key={option.value}
              ref={on ? checked : undefined}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              onClick={() => setThemeChoice(option.value)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className="h-option flex-1 whitespace-nowrap rounded-sm px-2 text-label text-ink-2 transition-colors duration-150 ease-standard hover:text-ink aria-checked:bg-panel-2 aria-checked:font-medium aria-checked:text-ink aria-checked:shadow-[inset_0_0_0_1px_var(--color-seam-strong)]"
            >
              {t(option.label)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
