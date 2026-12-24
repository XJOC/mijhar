import type { ReactNode } from 'react';

/** A filter's name, then its value. On phones the name stands small over the value, so each has the chip's whole width. */
export function ChipWords({ name, children }: { name: string; children: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2 max-phone:flex-col max-phone:items-start max-phone:gap-0">
      <span className="text-muted max-phone:max-w-full max-phone:truncate max-phone:text-label-small max-phone:leading-tight">{name}</span>
      {children}
    </span>
  );
}
