import { Icon } from '../../components/icons';
import { popoverItemClass } from '../../components/Popover';
import { language, switchLanguage, t } from '../../i18n';
import { LANGUAGES } from '../../i18n/languages';

/**
 * One row per language, each named in its own language so it can be found
 * whatever the current one. Rows align to the menu's start; the name's own
 * script sets its direction.
 */
export function LanguageSwitch() {
  return (
    <div role="group" aria-label={t('language.label')}>
      {LANGUAGES.map((option) => {
        const current = option.code === language.code;
        return (
          <button
            key={option.code}
            type="button"
            lang={option.code}
            aria-current={current}
            onClick={() => {
              if (!current) {
                switchLanguage(option.code);
              }
            }}
            className={popoverItemClass}
          >
            <span className="flex-1 text-start">{option.name}</span>
            {current && <Icon name="check" />}
          </button>
        );
      })}
    </div>
  );
}
