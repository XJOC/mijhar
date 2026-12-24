import type { ReactNode } from 'react';

import type { Hex } from '../../identity/colorMath';

interface ColorFieldProps {
  /** Names the hex field. */
  label: string;
  /** Names the swatch that opens the system's picker. */
  pickLabel: string;
  text: string;
  /** The colour on the swatch; null leaves it empty. */
  shown: Hex | null;
  placeholder?: string;
  invalid: boolean;
  describedBy: string;
  onType: (text: string) => void;
  onLeave: () => void;
  onPick: (hex: string) => void;
  children?: ReactNode;
}

// A native picker needs a colour to start from.
const PICKER_START = '#b8862b';

/** A swatch that opens the picker, and the colour as HEX beside it. */
export function ColorField({ label, pickLabel, text, shown, placeholder, invalid, describedBy, onType, onLeave, onPick, children }: ColorFieldProps) {
  return (
    <div className="flex items-center gap-2">
      <label
        style={{ background: shown ?? 'var(--color-bg)' }}
        className="relative size-field shrink-0 overflow-hidden rounded-md border border-seam-strong has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent"
      >
        <span className="sr-only">{pickLabel}</span>
        <input type="color" value={(shown ?? PICKER_START).toLowerCase()} onChange={(event) => onPick(event.target.value)} className="absolute -inset-2 size-13 cursor-pointer opacity-0" />
      </label>
      <input
        dir="ltr"
        value={text}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        aria-label={label}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        onChange={(event) => onType(event.target.value)}
        onBlur={onLeave}
        className="h-field w-33 rounded-md border border-seam-strong bg-panel px-2.5 text-start font-mono text-code uppercase transition-colors duration-150 ease-standard placeholder:text-muted hover:border-muted focus:border-accent focus:outline-none aria-[invalid=true]:border-down"
      />
      {children}
    </div>
  );
}
