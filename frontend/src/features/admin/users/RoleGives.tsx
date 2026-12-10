import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';

/** Under the add form: what the chosen role gives, before the person has it. */
export function RoleGives({ name, gives }: { name: string; gives: string }) {
  return (
    <p className="flex items-start gap-2 text-label text-ink-2">
      <Icon name="badge" size={14} className="mt-0.75 text-muted" />
      <span className="text-pretty">{fill(t('users.gives_role'), { name, gives })}</span>
    </p>
  );
}
