import type { AlertDetail } from '../../../api/types';
import { RecipientRoster } from '../../mail/RecipientRoster';
import { rejectedPeople } from './ProblemBlock';

export function RecipientList({ alert }: { alert: AlertDetail }) {
  return <RecipientRoster recipients={alert.recipients} rejected={new Set(rejectedPeople(alert).map((person) => person.id))} />;
}
