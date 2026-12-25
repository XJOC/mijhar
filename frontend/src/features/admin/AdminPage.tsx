import type { ReactNode } from 'react';

interface AdminPageProps {
  title: string;
  /** What the page is for, or what its subject is, in a line under the name. */
  lede?: ReactNode;
  /** The one thing to begin from here, at the end of the header. */
  action?: ReactNode;
  children: ReactNode;
}

export function AdminPage({ title, lede, action, children }: AdminPageProps) {
  return (
    <section className="flex max-w-5xl flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
        <div className="min-w-0">
          <h1 className="page-title wrap-anywhere">{title}</h1>
          {lede !== undefined && <p className="mt-0.5 max-w-[78ch] text-control text-muted text-pretty">{lede}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

interface AdminSectionProps {
  title: string;
  children: ReactNode;
}

/** A titled block inside an admin page, such as "Add a user" or "Folders". */
export function AdminSection({ title, children }: AdminSectionProps) {
  return (
    <section className="flex flex-col gap-3 rounded-sheet bg-panel p-5 max-phone:p-4">
      <h2 className="text-title font-semibold">{title}</h2>
      {children}
    </section>
  );
}
