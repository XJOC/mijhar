import { ServerStatus } from './components/ServerStatus';
import { t } from './i18n';

export function App() {
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="mb-4 text-2xl font-semibold">{t('app.name')}</h1>
      <ServerStatus />
    </main>
  );
}
