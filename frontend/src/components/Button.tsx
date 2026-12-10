import type { ButtonHTMLAttributes, Ref } from 'react';

type Variant = 'primary' | 'secondary' | 'danger';

// DESIGN.md, Buttons: a seam-bordered label until it is the one primary action.
const BASE =
  'inline-flex h-control items-center justify-center gap-1.75 whitespace-nowrap rounded-sm border px-2.75 text-control font-medium transition-colors duration-150 ease-standard disabled:cursor-not-allowed disabled:opacity-60';

const VARIANT_CLASS: Record<Variant, string> = {
  primary: 'border-accent bg-accent text-on-accent hover:bg-accent-hover',
  secondary: 'border-seam-strong text-ink hover:bg-panel-2',
  danger:
    'border-dashed border-down-line text-down hover:border-solid hover:bg-down-wash',
};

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
