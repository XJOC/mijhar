import { QueryView } from '../../../components/QueryView';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { AdminPage } from '../AdminPage';
import { useSignIn } from '../adminQueries';
import { SettingSheet } from '../SettingLine';
import { AllowedEmail } from './AllowedEmail';
import { NewPeople } from './NewPeople';
import { PasswordMethod } from './PasswordMethod';
import { ProviderMethod } from './ProviderMethod';

/** Settings › Sign-in: a line for each way in, then who may use the identity provider's. */
export function SignInPage() {
  const settings = useSignIn();
  return (
    <AdminPage title={t('signin.title')} lede={t('signin.desc')}>
      <QueryView query={settings} loading={<Skeleton lines={6} />}>
        {(data) => (
          <SettingSheet>
            <PasswordMethod settings={data} />
            <ProviderMethod settings={data} />
            {/* Both rule the provider's sign-in alone, so they wait for one. */}
            {data.oidc_configured && <AllowedEmail settings={data} />}
            {data.oidc_configured && <NewPeople settings={data} />}
          </SettingSheet>
        )}
      </QueryView>
    </AdminPage>
  );
}
