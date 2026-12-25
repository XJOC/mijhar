import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';

import { ApiError, apiSend } from '../../../api/client';
import type { User, WrittenRole } from '../../../api/types';
import { ConfirmAction } from '../../../components/ConfirmAction';
import { plural, t } from '../../../i18n';
import { AssistantPolicy } from '../../assistant/Policy';
import { fill } from '../../dashboards/drill';
import { adminKeys, useAdminMutation } from '../adminQueries';
import { LineNote, Locked, SettingLine, SettingSheet } from '../SettingLine';
import { quoted } from './sentence';
import type { RoleData } from './useRoleData';

/** What the assistant may see through the role, which is set apart from what its people see. */
export function AssistantLine({ data, role }: { data: RoleData; role: WrittenRole }) {
  return (
    <SettingLine label={t('assistant.policy')}>
      <AssistantPolicy data={data} role={role} />
      <LineNote>{t('assistant.policy_hint')}</LineNote>
    </SettingLine>
  );
}

interface DeleteLineProps {
  role: WrittenRole;
  holders: readonly User[];
  /** Lets the page be left with a draft on it. */
  allowLeave: () => void;
}

function DeleteLine({ role, holders, allowLeave }: DeleteLineProps) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const remove = useAdminMutation(
    () => apiSend<never>('DELETE', `/admin/roles/${String(role.id)}`),
    [adminKeys.roles],
    () => {
      allowLeave();
      void navigate('/settings/people/roles', { replace: true, state: { deleted: role.name } });
    },
  );
  const name = quoted(role.name);
  if (holders.length > 0) {
    return (
      <SettingLine label={t('action.delete')}>
        <Locked>{fill(plural('roles.refuse', holders.length, String(holders.length)), { name })}</Locked>
      </SettingLine>
    );
  }
  return (
    <SettingLine label={t('action.delete')}>
      <ConfirmAction
        label={t('roles.confirm_yes')}
        question={fill(t('roles.confirm_delete'), { name })}
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate(undefined, {
          onError: (error) => {
            // Someone was given the role after this page was read, or it is gone: the lists then say so.
            if (error instanceof ApiError && (error.status === 409 || error.status === 404)) {
              void client.invalidateQueries({ queryKey: adminKeys.users });
              void client.invalidateQueries({ queryKey: adminKeys.roles });
            }
          },
        })}
      />
    </SettingLine>
  );
}

/** What is set about a saved role beside what it grants, each at once and on its own. */
export function RoleLines({ data, ...deletion }: DeleteLineProps & { data: RoleData }) {
  return (
    <SettingSheet>
      <AssistantLine data={data} role={deletion.role} />
      <DeleteLine {...deletion} />
    </SettingSheet>
  );
}
