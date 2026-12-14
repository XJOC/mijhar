import { COMPARISONS } from '../../api/builder';
import type { BuilderJoin } from '../../api/builder';
import { t } from '../../i18n';
import type { JoinDirection } from './joinDirection';
import { Id, Sentence } from './ui';

/** What a join does, in one sentence a person who does not know the word "join" can read. */
export function JoinSentence({ join, direction }: { join: BuilderJoin; direction: JoinDirection }) {
  if (join.comparison && join.comparison !== 'eq') {
    return <bdi dir="ltr"><Id>{`${join.from}.${join.column}`}</Id> {COMPARISONS[join.comparison]} <Id>{`${join.table}.${join.ref_column}`}</Id></bdi>;
  }
  const slots = {
    from: <Id>{join.from}</Id>,
    table: <Id>{join.table}</Id>,
    column: <Id>{join.column}</Id>,
    ref: <Id>{join.ref_column}</Id>,
  };
  const text = {
    many_to_one: t('builder.join_many_to_one'),
    one_to_many: t('builder.join_one_to_many'),
    manual: t('builder.join_manual'),
  }[direction];
  return <Sentence text={text} slots={slots} />;
}
