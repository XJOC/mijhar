import { t, type MessageKey } from '../../i18n';
import { useSubjectText } from '../questions/words';
import type { SqlSource } from './generate';
import type { Missing } from './missing';
import { Id, Sentence, StepError } from './ui';

const REMEDY: Record<SqlSource['kind'], MessageKey> = {
  table: 'builder.remedy.table',
  join: 'builder.remedy.join',
  condition: 'builder.remedy.condition',
  measure: 'builder.remedy.measure',
  breakdown: 'builder.remedy.breakdown',
  column: 'builder.remedy.column',
  sort: 'builder.remedy.sort',
  limit: 'builder.remedy.table',
};

const WHAT: Record<Missing['what'], MessageKey> = {
  table: 'builder.missing_table',
  column: 'builder.missing_column',
  filter: 'builder.missing_filter',
  filter_kind: 'builder.missing_filter_kind',
};

/** One missing part, explained in coral: what left, and what to do about it. */
function Note({ missing }: { missing: Missing }) {
  const words = useSubjectText();
  const slots = { table: <Id>{missing.table ?? ''}</Id>, column: <Id>{missing.column ?? ''}</Id>, filter: <Id>{missing.filter ?? ''}</Id> };
  return (
    <StepError>
      <Sentence text={words(WHAT[missing.what])} slots={slots} /> {t(REMEDY[missing.source.kind])}
    </StepError>
  );
}

/** The explanations for the parts of one step that the database or the dashboard no longer has. */
export function MissingNotes({ missing, kinds }: { missing: Missing[]; kinds: SqlSource['kind'][] }) {
  return missing
    .filter((item) => kinds.includes(item.source.kind))
    .map((item) => <Note key={`${item.source.kind}:${'index' in item.source ? String(item.source.index) : ''}:${item.what}`} missing={item} />);
}
