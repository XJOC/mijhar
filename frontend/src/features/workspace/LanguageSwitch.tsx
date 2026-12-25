import { Icon } from '../../components/icons';
import { MENU_ROW } from '../../components/menu';
import { language, switchLanguage, t } from '../../i18n';
import { LANGUAGES } from '../../i18n/languages';

/**
 * The language in use, and behind it a row for each: named in its own language
 * so it can be found whatever the current one. Rows align to the menu's start;
 * the name's own script sets its direction.
 */
export function LanguageSwitch() {
  const inUse = LANGUAGES.find((option) => option.code === language.code);
  return (
    <details>
      <summary className={`${MENU_ROW} cursor-pointer before:mx-1.25`}>
        <span className="flex-1">{t('language.label')}</span>
        <bdi className="text-muted">{inUse?.name}</bdi>
      </summary>
      <div role="group" aria-label={t('language.label')}>
        {LANGUAGES.map((option) => {
          const current = option === inUse;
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
              className={MENU_ROW}
            >
              <span className="flex-1 text-start">{option.name}</span>
              {current && <Icon name="check" />}
            </button>
          );
        })}
      </div>
    </details>
  );
}
