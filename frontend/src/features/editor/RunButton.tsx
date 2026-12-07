import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';

// Apple keyboards name the key ⌘; everyone else presses Ctrl.
const SHORTCUT = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘↵' : 'Ctrl ↵';

interface RunButtonProps {
  onRun: () => void;
  pending: boolean;
  primary: boolean;
  /** The run bar shows the keyboard shortcut; the phone's size line has no keyboard to name. */
  shortcut?: boolean;
  className?: string;
}

export function RunButton({ onRun, pending, primary, shortcut = false, className = '' }: RunButtonProps) {
  return (
    <Button variant={primary ? 'primary' : 'secondary'} onClick={onRun} disabled={pending} className={className}>
      <Icon name="play" />
      {pending ? t('editor.running') : t('editor.run')}
      {shortcut && (
        <kbd
          dir="ltr"
          className={`rounded-sm border px-1.25 font-mono text-mono-small font-normal ${primary ? 'border-on-accent/35 text-on-accent' : 'border-seam-strong text-muted'}`}
        >
          {SHORTCUT}
        </kbd>
      )}
    </Button>
  );
}
