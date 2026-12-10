import { useState } from 'react';

import type { Me, User } from '../../../api/types';
import { ErrorState } from '../../../components/ErrorState';
import { t } from '../../../i18n';
import type { Reach } from '../../mail/recipients';
import { RecipientsPicker } from '../../mail/RecipientsPicker';
import { useViewers } from '../../mail/useViewers';
import { Group, Hint } from './GroupShell';

interface RecipientsGroupProps {
  users: readonly User[];
  me: Me;
  reach: Reach | null;
  selected: readonly number[];
  onChange: (ids: number[]) => void;
  /** Who may receive, when it is not an alert's one card. */
  hint?: string;
}

/** "المستلمون": the shared picker. Who sees the folder is asked only once the box is first used. */
export function RecipientsGroup({ users, me, reach, selected, onChange, hint = t('alert.hint_recipients') }: RecipientsGroupProps) {
  const [armed, setArmed] = useState(false);
  const viewers = useViewers(reach?.folderId ?? null, armed);
  return (
    <Group title={t('mail.recipients_label')} count={selected.length}>
      <RecipientsPicker users={users} me={me} selected={selected} onChange={onChange} eligibility={viewers.eligibility} folderName={reach?.folderName ?? ''} onOpen={() => setArmed(true)} />
      {viewers.error !== null && <ErrorState error={viewers.error} onRetry={viewers.retry} />}
      <Hint>{hint}</Hint>
    </Group>
  );
}
