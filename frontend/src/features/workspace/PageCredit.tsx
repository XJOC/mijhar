import { t } from '../../i18n';
import { useShell } from './shell';

/**
 * The "built with" credit shows once per screen: in the column's foot when a
 * column shows, otherwise here at the foot of the page, and on phones always
 * here, because the column's foot is dropped in the drawer.
 */
export function PageCredit({ className = '' }: { className?: string }) {
  const { columnShown } = useShell();
  return <p className={`text-end text-label text-muted ${columnShown ? 'hidden max-phone:block' : ''} ${className}`}>{t('workspace.credit')}</p>;
}
