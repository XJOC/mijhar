import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { saveMeasure, takenResultNames, uniqueName } from './defOps';
import { joinDirection } from './joinDirection';
import { TableName } from './ui';

/** Says that a join may count a row more than once, and offers the count that does not. */
export function RepeatWarning({ index }: { index: number }) {
  const { def, schema, onDef } = useBuilderEnv();
  const join = def.joins[index];
  if (!join) return null;
  const direction = joinDirection(join, schema);
  if (join.kind === 'right_outer' ? direction === 'one_to_many' : direction === 'many_to_one') return null;
  const source = join.kind === 'right_outer' ? join.table : def.table;
  const keys = schema.tables.find((item) => item.name === source)?.columns.filter((c) => c.primary_key);
  const key = keys?.length === 1 ? keys[0] : undefined;
  const already = def.measures.some((m) => m.fn === 'distinct' && 'table' in m.column && m.column.table === source && m.column.name === key?.name);
  return (
    <div className="flex flex-wrap items-center gap-x-2 text-label text-ink-2">
      <Icon name="warn" size={16} className="text-warn" />
      <span className="min-w-0 flex-1 text-pretty">{t('builder.join_repeat')}</span>
      {key && onDef && !already && def.measures.length < 20 && (
        <button
          type="button"
          className="min-h-option basis-full text-start text-accent-text underline underline-offset-3 max-phone:min-h-11"
          onClick={() => onDef(saveMeasure(def, null, { fn: 'distinct', column: { table: source, name: key.name }, as: uniqueName('distinct_count', takenResultNames(def)) }))}
        >
          {t('builder.join_distinct')}: <TableName table={source} />
        </button>
      )}
    </div>
  );
}
