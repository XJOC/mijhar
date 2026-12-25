import type { ButtonHTMLAttributes, Ref } from 'react';

type Variant = 'primary' | 'secondary' | 'danger' | 'danger-row';

// DESIGN.md, Buttons: a bordered label until it is the one primary action, which is ink: the brand's colour is the answers'.
const BASE =
  'inline-flex h-control items-center justify-center gap-2 whitespace-nowrap rounded-sm border px-3.5 text-control font-medium transition-colors duration-150 ease-standard disabled:cursor-not-allowed disabled:opacity-60';

const VARIANT_CLASS: Record<Variant, string> = {
  primary: 'border-ink bg-ink text-panel hover:border-ink-hover hover:bg-ink-hover',
  secondary: 'border-seam-strong bg-panel text-ink hover:bg-panel-2',
  danger:
    'border-dashed border-down-line text-down hover:border-solid hover:bg-down-wash',
  // On every row of a list, where a frame on each would draw the eye to what is pressed least.
  'danger-row': 'border-transparent text-down hover:bg-down-wash',
};

/** With `aria-disabled` while a request is out: dimmed, and still in the tab order, so the focus is not lost with the press. */
export const WAITING = 'aria-disabled:cursor-not-allowed aria-disabled:opacity-60';

export function buttonClass(variant: Variant = 'secondary'): string {
  return `${BASE} ${VARIANT_CLASS[variant]}`;
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({ variant = 'secondary', type = 'button', className = '', ...props }: ButtonProps) {
  return <button type={type} className={`${buttonClass(variant)} ${className}`} {...props} />;
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** The Arabic name read out for the icon. */
  label: string;
  /** `card` is the 26px muted action inside a board cell; `bar` the 32px one elsewhere. */
  size?: 'bar' | 'card';
}

export function IconButton({ label, size = 'bar', type = 'button', className = '', ...props }: IconButtonProps) {
  const box = size === 'card' ? 'size-tool text-muted' : 'size-control text-ink-2';
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`grid shrink-0 place-items-center rounded-sm transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-60 ${box} ${className}`}
      {...props}
    />
  );
}
