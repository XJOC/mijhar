import type { ReactNode } from 'react';

/** The page's padding for the dashboard's loading and failure states; its content lays out its own columns. */
export function PagePadding({ children }: { children: ReactNode }) {
  return <div className="px-6 pt-4.5 max-phone:px-3.5 max-phone:pt-3.5">{children}</div>;
}
