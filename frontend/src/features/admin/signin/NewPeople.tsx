import type { SignInSettings } from '../../../api/types';
import { Button, WAITING } from '../../../components/Button';
import { RequestError } from '../../../components/form';
import { t } from '../../../i18n';
import { adminKeys, useAdminMutation } from '../adminQueries';
import { LineNote, SettingLine } from '../SettingLine';
import { saveSignIn } from './signInInput';

/** What happens to someone the provider knows and Mijhar does not: turned away, or given an empty account. */
export function NewPeople({ settings }: { settings: SignInSettings }) {
  const save = useAdminMutation((auto_create: boolean) => saveSignIn({ auto_create, domains: settings.domains }), [adminKeys.signIn]);
  const on = settings.auto_create;
  // The server makes no account without a domain to bound it, also where the switch was left on.
  const bounded = settings.domains.length > 0;
  return (
    <SettingLine label={t('signin.auto_title')}>
      <span role="status">{t(on && bounded ? 'signin.auto_on' : 'signin.auto_off')}</span>
      {/* One button for both ways, so the focus is still on it once the setting has changed. */}
      {(on || bounded) && (
        <Button variant={on ? 'danger' : 'secondary'} aria-disabled={save.isPending} className={WAITING} onClick={() => !save.isPending && save.mutate(!on)}>
          {t(on ? 'signin.auto_stop' : 'signin.auto_start')}
        </Button>
      )}
      <RequestError error={save.error} />
      <LineNote>
        {bounded ? t('signin.auto_hint') : t('signin.needs_domains')}
        {on && bounded && ` ${t('signin.auto_warning')}`}
      </LineNote>
    </SettingLine>
  );
}
