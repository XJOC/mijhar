import type { ReactNode } from 'react';

interface TickProps {
  checked: boolean;
  /** What comes next waits for this one: the button that asks for it brings the focus here. */
  wanted?: boolean;
  onChange: (on: boolean) => void;
  children: ReactNode;
}

export function Tick({ checked, wanted = false, onChange, children }: TickProps) {
  return (
    <label className="flex min-h-control cursor-pointer items-start gap-2.5 py-2 text-control">
      <input
        type="checkbox" checked={checked} data-wanted={wanted || undefined}
        onChange={(event) => onChange(event.target.checked)} className="mt-0.75 size-4.5 shrink-0 accent-accent"
      />
      <span className="min-w-0 text-pretty">{children}</span>
    </label>
  );
}
