import type { AlertDetail } from '../../../api/types';
import { t } from '../../../i18n';
import { rejectedPeople } from './ProblemBlock';

/** Name and the email in mono, LTR, per line; a person who stopped the alert from the email stays, struck through. */
export function RecipientList({ alert }: { alert: AlertDetail }) {
  const rejected = new Set(rejectedPeople(alert).map((person) => person.id));
  return (
    <section className="flex flex-col gap-1.5 px-4" aria-label={t('mail.recipients_label')}>
      <h3 className="text-control font-semibold">
        {t('mail.recipients_label')} <span className="font-mono text-mono-small text-muted">{alert.recipients.length}</span>
      </h3>
      <ul>
        {alert.recipients.map((person) => (
          <li key={person.user_id} className={`flex flex-wrap items-baseline justify-between gap-x-2 border-b border-grid py-1.5 text-control last:border-b-0 ${person.left ? 'text-muted' : ''}`}>
            <span>
              {person.name}
              {rejected.has(person.user_id) && <span className="text-label font-medium text-warn"> {t('alert.rejected')}</span>}
              {person.left && <span className="text-label"> {t('alert.left')}</span>}
            </span>
            <span dir="ltr" className={`font-mono text-mono-small text-muted ${person.left ? 'line-through' : ''}`}>
              {person.email}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
