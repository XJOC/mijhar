import type { ReactNode } from 'react';

interface AdminPageProps {
  title: string;
  children: ReactNode;
}

export function AdminPage({ title, children }: AdminPageProps) {
  return (
    <section className="flex max-w-5xl flex-col gap-6">
      <h1 className="text-headline font-semibold">{title}</h1>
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
    <section className="flex flex-col gap-3 rounded-md border border-seam bg-panel p-4">
      <h2 className="text-title font-semibold">{title}</h2>
      {children}
    </section>
  );
}
