import { Outlet } from 'react-router';

import type { Me } from '../api/types';
import { Sidebar } from '../features/workspace/Sidebar';

interface AppLayoutProps {
  user: Me;
}

export function AppLayout({ user }: AppLayoutProps) {
  return (
    <div className="flex min-h-screen">
      <Sidebar user={user} />
      <main className="min-w-0 flex-1 p-6">
        <Outlet />
      </main>
    </div>
  );
}
