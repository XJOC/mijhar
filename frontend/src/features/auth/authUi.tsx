import { useId, useState, type ReactNode } from 'react';

import { Icon } from '../../components/icons';
import { SkeletonBar } from '../../components/Skeleton';
import { useTheme } from '../../components/theme';
import { t } from '../../i18n';
import { IdentityBrand } from '../identity/BrandLockup';
import { PASSWORD_MAX, passwordLength } from './passwordRules';

/** The signed-out pages and the dialog share these, so a field looks the same everywhere (DESIGN.md, Auth card). */

export const authInputClass =
  'h-field w-full rounded-md border border-seam-strong bg-panel px-2.75 text-body text-ink transition-colors duration-150 ease-standard placeholder:text-muted hover:border-muted focus:border-accent focus:outline-none aria-[invalid=true]:border-down read-only:text-muted';

export const authButtonClass =
  // A page with no answers, so its one action carries the brand's colour.
  'inline-flex h-field w-full items-center justify-center gap-1.75 rounded-sm border border-accent bg-accent px-3.5 text-control font-medium text-on-accent transition-colors duration-150 ease-standard hover:bg-accent-hover aria-disabled:cursor-default aria-disabled:border-seam aria-disabled:bg-panel-2 aria-disabled:text-muted';

export const authSecondaryButtonClass =
  'inline-flex h-field w-full items-center justify-center gap-1.75 rounded-sm border border-seam-strong px-3.5 text-control font-medium text-ink no-underline transition-colors duration-150 ease-standard hover:bg-panel-2';

export function PathIcon({ d, size = 16 }: { d: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="shrink-0"
    >
      <path d={d} />
    </svg>
  );
}

export const COPY_PATH = 'M9 9h11v11H9zM5 15V4h10';
const EYE_PATH = 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z';
const EYE_OFF_PATH = `${EYE_PATH}M4 4l16 16`;

/** The page: one centred card, and the credit that stays visible under it. */
export function AuthPage({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 px-3 py-6 phone:px-4">
      {children}
      <p className="text-label text-muted">{t('workspace.credit')}</p>
    </main>
  );
}

interface AuthCardProps {
  title: string;
  subtitle?: string;
  children: ReactNode;
}

export function AuthCard({ title, subtitle, children }: AuthCardProps) {
  const theme = useTheme();
  return (
    <div className="flex w-full max-w-100 flex-col gap-4.5 rounded-sheet bg-panel p-5 phone:p-7">
      <div className="flex min-w-0 items-center text-headline font-semibold">
        <IdentityBrand size="login" theme={theme} />
      </div>
      <div>
        <h1 className="text-headline font-semibold text-balance">{title}</h1>
        {subtitle !== undefined && <p className="mt-1 text-control text-ink-2 text-pretty">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

export function AuthCardSkeleton() {
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true" className="flex w-full max-w-100 flex-col gap-4 rounded-sheet bg-panel p-5 phone:p-7">
      <SkeletonBar className="h-7.5 w-1/3" />
      <SkeletonBar className="h-5 w-2/3" />
      <SkeletonBar className="h-field w-full" />
      <SkeletonBar className="h-field w-full" />
      <SkeletonBar className="h-field w-full" />
    </div>
  );
}

interface AlertBlockProps {
  title: ReactNode;
  hint?: ReactNode;
}

/** The one place a failure is said, above the button. */
export function AlertBlock({ title, hint }: AlertBlockProps) {
  return (
    <div role="alert" className="flex gap-2.5 rounded-md border border-down-line bg-down-wash px-3 py-2.5 text-control text-ink">
      <span className="mt-1 text-down">
        <Icon name="warn" />
      </span>
      <div className="min-w-0">
        <p className="font-semibold text-pretty">{title}</p>
        {hint !== undefined && <p className="text-ink-2 text-pretty">{hint}</p>}
      </div>
    </div>
  );
}

/** A confirmation line with a green check; `role=status` so it is read out once. */
export function SuccessLine({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="flex items-start gap-2 text-label text-up">
      <span className="mt-1">
        <Icon name="check" size={16} />
      </span>
      <span className="text-pretty">{children}</span>
    </p>
  );
}

interface FieldShellProps {
  id: string;
  label: string;
  /** Beside the label, such as "Generate". */
  labelAction?: ReactNode;
  hint?: string | undefined;
  error?: string | undefined;
  /** Shown at the end of the note row, such as the length count. */
  counter?: string | undefined;
  children: ReactNode;
}

export function FieldShell({ id, label, labelAction, hint, error, counter, children }: FieldShellProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex min-h-option items-center justify-between gap-2">
        <label htmlFor={id} className="text-label font-medium text-ink-2">
          {label}
        </label>
        {labelAction}
      </div>
      {children}
      <div className="flex items-start justify-between gap-3">
        <span id={`${id}-note`} className="flex min-w-0 flex-col gap-0.5 text-label-small text-pretty">
          {error !== undefined && (
            <span className="flex gap-1.5 text-down">
              <span className="mt-0.5">
                <Icon name="warn" size={14} />
              </span>
              {error}
            </span>
          )}
          {hint !== undefined && <span className="text-muted">{hint}</span>}
        </span>
        {counter !== undefined && (
          <span dir="ltr" className="shrink-0 font-figure text-figure-small text-muted">
            {counter}
          </span>
        )}
      </div>
    </div>
  );
}

interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'email';
  autoComplete: string;
  /** Email is Latin text in both languages: left to right, in the mono face. */
  latin?: boolean;
  hint?: string;
  error?: string | undefined;
  readOnly?: boolean;
  name?: string;
  onBlur?: () => void;
}

export function TextField({ label, value, onChange, type = 'text', autoComplete, latin = false, hint, error, readOnly = false, name, onBlur }: TextFieldProps) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <input
        id={id}
        name={name}
        onBlur={onBlur}
        type={type}
        value={value}
        readOnly={readOnly}
        autoComplete={autoComplete}
        aria-invalid={error !== undefined}
        aria-describedby={`${id}-note`}
        dir={latin ? 'ltr' : undefined}
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
        className={`${authInputClass} ${latin ? 'font-mono text-control' : ''}`}
      />
    </FieldShell>
  );
}

interface PasswordFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'new-password' | 'current-password';
  hint?: string;
  error?: string | undefined;
  /** Shows the `n/128` count; the setup form and the admin dialog use it. */
  showCount?: boolean;
  /** Unmasked from outside, for a generated password. */
  revealed?: boolean;
  /** Read-only while sending, so focus can stay on the button. */
  readOnly?: boolean;
  labelAction?: ReactNode;
  name?: string;
  onBlur?: () => void;
}

export function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  hint,
  error,
  showCount = false,
  revealed = false,
  readOnly = false,
  labelAction,
  name,
  onBlur,
}: PasswordFieldProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const visible = shown || revealed;
  return (
    <FieldShell
      id={id}
      label={label}
      labelAction={labelAction}
      hint={hint}
      error={error}
      counter={showCount ? `${String(passwordLength(value))}/${String(PASSWORD_MAX)}` : undefined}
    >
      {/* LTR wrapper: the toggle sits at the physical right in both languages. */}
      <div dir="ltr" className="relative flex items-center">
        <input
          id={id}
          name={name}
          onBlur={onBlur}
          type={visible ? 'text' : 'password'}
          value={value}
          readOnly={readOnly}
          autoComplete={autoComplete}
          aria-invalid={error !== undefined}
          aria-describedby={`${id}-note`}
          spellCheck={false}
          onChange={(event) => onChange(event.target.value)}
          className={`${authInputClass} pe-11.5 text-start ${visible ? 'font-mono text-control' : ''}`}
        />
        <button
          type="button"
          aria-label={t('auth.show_password')}
          aria-pressed={visible}
          onClick={() => setShown(!shown)}
          className="absolute end-1 grid size-control place-items-center max-phone:end-0 rounded-sm text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink"
        >
          <PathIcon d={visible ? EYE_OFF_PATH : EYE_PATH} />
        </button>
      </div>
    </FieldShell>
  );
}
