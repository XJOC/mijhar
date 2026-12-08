import { Icon } from '../../components/icons';
import { popoverItemClass } from '../../components/Popover';
import { language, switchLanguage, t } from '../../i18n';
import { LANGUAGES } from '../../i18n/languages';

/** One row per language, each named in its own language so it can be found whatever the current one. */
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
            dir={option.dir}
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
