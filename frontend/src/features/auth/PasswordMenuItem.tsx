import { Icon } from '../../components/icons';
import { MENU_ROW } from '../../components/menu';
import { t } from '../../i18n';
import type { Me } from '../../api/types';
import { mayChangePassword } from './ownPassword';
import { useAuthMethods } from './useAuthMethods';

/** The account menu's way to the dialog. It asks how people sign in only for someone who has a password. */
function Item({ user, onOpen }: { user: Me; onOpen: () => void }) {
  const methods = useAuthMethods();
  if (!mayChangePassword(user, methods.data)) return null;
  return (
    <button type="button" onClick={onOpen} className={MENU_ROW}>
      <Icon name="edit" />
      {t('account.password')}
    </button>
  );
}

export function PasswordMenuItem(props: { user: Me; onOpen: () => void }) {
  return props.user.has_password === true ? <Item {...props} /> : null;
}
