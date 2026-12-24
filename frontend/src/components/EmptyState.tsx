import type { ReactNode } from 'react';

interface EmptyStateProps {
  message: string;
}

export function EmptyState({ message }: EmptyStateProps) {
  return <p className="py-6 text-control text-ink-2 text-pretty">{message}</p>;
}

/** A whole page or board with nothing on it: what that means, what to do, and the way to do it for whoever can. */
export function EmptyBlock({ title, message, children }: Partial<EmptyStateProps> & { title: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-96 flex-col items-center justify-center gap-3 rounded-sheet bg-panel px-7 py-10 text-center max-phone:min-h-72.5 max-phone:px-4.5">
      <h2 className="text-title font-semibold text-balance">{title}</h2>
      {message !== undefined && <p className="max-w-[56ch] text-control text-ink-2 text-pretty">{message}</p>}
      {children}
    </div>
  );
}
