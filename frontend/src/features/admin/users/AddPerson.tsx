import { useEffect, useRef, useState } from 'react';

import type { User, WrittenRole } from '../../../api/types';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { AdminSection } from '../AdminPage';
import { NewUserForm } from './NewUserForm';

interface AddPersonProps {
  roles: readonly WrittenRole[];
  /** What each role gives, in one line. */
  sentences: ReadonlyMap<number, string>;
  onAdded: (user: User) => void;
}

/** What the page is for, with the way to add a person at its end. Pressed, the form stands over the list in the button's place. */
export function AddPerson({ roles, sentences, onAdded }: AddPersonProps) {
  const [adding, setAdding] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  /** The form was left without adding anyone, so the focus goes back to the button once that is there again. */
  const left = useRef(false);
  useEffect(() => {
    if (!adding && left.current) {
      left.current = false;
      opener.current?.focus();
    }
  }, [adding]);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <p className="max-w-[78ch] text-control text-muted text-pretty">{t('users.lede')}</p>
        {!adding && (
          <Button ref={opener} variant="primary" onClick={() => setAdding(true)}>
            <Icon name="plus" />
            {t('users.add')}
          </Button>
        )}
      </div>
      {adding && (
        <AdminSection title={t('users.add')}>
          <NewUserForm
            roles={roles}
            sentences={sentences}
            onAdded={(user) => {
              setAdding(false);
              onAdded(user);
            }}
            onCancel={() => {
              left.current = true;
              setAdding(false);
            }}
          />
        </AdminSection>
      )}
    </>
  );
}
