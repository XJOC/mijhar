import { t } from '../../i18n';

/** The two widths a message is read at: a phone's, and the one column of at most 600px that a desktop client gives it. */
export type FrameWidth = 'phone' | 'desktop';

const WIDTH_PX: Record<FrameWidth, number> = { phone: 375, desktop: 600 };

interface EmailFrameProps {
  html: string;
  /** A sentence for screen readers, such as the subject. */
  title: string;
  width: FrameWidth;
  height?: number;
}

/**
 * The message as the mail client will show it, in an `iframe` with an empty `sandbox`: no script runs, nothing
 * submits, the page cannot reach out of it or read the app's origin. The HTML is what the server wrote, so
 * the preview is the email. The message is always on a light page, because the reader's client decides the
 * theme and not Mijhar.
 */
export function EmailFrame({ html, title, width, height = 600 }: EmailFrameProps) {
  return (
    <iframe
      sandbox=""
      srcDoc={html}
      title={title}
      style={{ width: `min(100%, ${String(WIDTH_PX[width])}px)`, height }}
      className="mx-auto block rounded-md border border-seam bg-white"
    />
  );
}

interface FrameWidthControlProps {
  value: FrameWidth;
  onChange: (width: FrameWidth) => void;
}

/** "الجوال | الحاسوب": the frame's width. */
export function FrameWidthControl({ value, onChange }: FrameWidthControlProps) {
  const option = (id: FrameWidth, label: string) => (
    <button
      key={id}
      type="button"
      aria-pressed={value === id}
      onClick={() => onChange(id)}
      className="inline-flex h-option items-center rounded-sm px-2.5 text-control text-muted transition-colors duration-150 ease-standard hover:text-ink aria-pressed:bg-panel-2 aria-pressed:font-medium aria-pressed:text-ink aria-pressed:ring-1 aria-pressed:ring-seam-strong aria-pressed:ring-inset"
    >
      {label}
    </button>
  );
  return (
    <div role="group" aria-label={t('mail.frame_width')} className="flex rounded-md border border-seam bg-panel p-0.75">
      {option('phone', t('mail.frame_phone'))}
      {option('desktop', t('mail.frame_desktop'))}
    </div>
  );
}
