import { useScreen } from '../../startup';
import { AuthCardSkeleton, AuthPage } from './authUi';

function Loading() {
  return (
    <AuthPage>
      <AuthCardSkeleton />
    </AuthPage>
  );
}

export function LazyLoginPage() {
  return useScreen('login') ?? <Loading />;
}

export function LazySetupPage() {
  return useScreen('setup') ?? <Loading />;
}
