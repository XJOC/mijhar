import type { BuilderBreakdown, BuilderCondition, BuilderMeasure, BuilderSort, ColumnRef } from '../../api/builder';
import { t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { useBuilderEnv } from './BuilderContext';
import { presetOf } from './conditionModel';
import { columnLabel } from './labels';
import { fnWord } from './MeasurePanels';
import { measureWords } from './outputNames';
import { Word } from './Pill';
import { isComputedRef, isResultRef } from './refs';
import { sortKey, sortTargets, sortWords } from './sortWords';
import { Id } from './ui';

const SHOWN_VALUES = 3;

/**
 * A column as a pill says it: the admin's name alone, with the database's own on hover. A column nobody named keeps
 * its own, with its table before it where that is not the question's.
 */
function ColumnWord({ column, gone = false }: { column: ColumnRef; gone?: boolean }) {
  const { def, labels } = useBuilderEnv();
  const strike = gone ? 'line-through decoration-1' : '';
  if (isComputedRef(column)) return <Id className={strike}>{column.computed}</Id>;
  const full = `${column.table}.${column.name}`;
  const label = columnLabel(labels, column.table, column.name);
  if (label !== null) return <bdi title={full} className={strike}>{label}</bdi>;
  return <Id className={strike}>{column.table === def.table ? column.name : full}</Id>;
}

function Gone() {
  return <span className="font-normal"> {t('builder.gone')}</span>;
}

function FilterLabel({ name }: { name: string | null | undefined }) {
  const { filters } = useBuilderEnv();
  if (name === null || name === undefined) {
    return null;
  }
  return <bdi>{filters.find((filter) => filter.name === name)?.label ?? name}</bdi>;
}

/** The first few values; a longer list says how many more it has. */
function Values({ values }: { values: string[] }) {
  const more = values.length - SHOWN_VALUES;
  return (
    <span title={more > 0 ? values.join(`${t('list.comma')} `) : undefined}>
      {values.slice(0, SHOWN_VALUES).map((value, index) => (
        <span key={value}>
          {index > 0 && `${t('list.comma')} `}
          <bdi>{value}</bdi>
        </span>
      ))}
      {more > 0 && <Word> {t('shelf.more_columns').replace('{count}', String(more))}</Word>}
    </span>
  );
}

/** What a condition says after its column: ": مكتمل", ": آخر 12 شهراً", " من فلتر المدينة". */
function ConditionRest({ condition }: { condition: BuilderCondition }) {
  switch (condition.op) {
    case 'is':
      return <>: <Values values={condition.values} /></>;
    case 'filter':
    case 'filter_month':
      return <> <Word>{t('builder.from_filter')}</Word> <FilterLabel name={condition.filter} /></>;
    case 'filter_range':
      return (
        <>
          {' '}<Word>{t('builder.from_filter')}</Word> <FilterLabel name={condition.from} />
          {condition.from != null && condition.to != null && <Word> {t('builder.and')} </Word>}
          <FilterLabel name={condition.to} />
        </>
      );
    case 'last': {
      const preset = presetOf(condition);
      return <>: {preset === null ? `${t('builder.last_n')} ${String(condition.count)} ${t(`builder.unit.${condition.unit}`)}` : t(`builder.preset.${preset}`)}</>;
    }
    case 'between':
      return <> <Word>{t('builder.op.between')}</Word> <bdi>{condition.values[0] ?? ''}</bdi> <Word>{t('builder.and')}</Word> <bdi>{condition.values[1] ?? ''}</bdi></>;
    default:
      return 'values' in condition ? <> <Word>{t(`builder.op.${condition.op}`)}</Word> <Values values={condition.values} /></> : <> <Word>{t(`builder.op.${condition.op}`)}</Word></>;
  }
}

/** The words of a condition pill. `gone` strikes the column and says "حُذف" in place of the words. */
export function ConditionWords({ condition, gone }: { condition: BuilderCondition; gone: boolean }) {
  return <><ColumnWord column={condition.column} gone={gone} />{gone ? <Gone /> : <ConditionRest condition={condition} />}</>;
}

export function MeasureWords({ measure, gone }: { measure: BuilderMeasure; gone: boolean }) {
  const { def, labels, schema } = useBuilderEnv();
  if (measure.fn === 'count') return measureWords(measure, def, { labels, schema });
  return <>{fnWord(measure.fn)} <ColumnWord column={measure.column} gone={gone} />{gone && <Gone />}</>;
}

/** "تاريخ الطلب: الشهر", "المبلغ: كل 100", and "تراكمي" after either where the numbers add up along it. */
export function BreakdownWords({ breakdown, gone }: { breakdown: BuilderBreakdown; gone: boolean }) {
  const { def } = useBuilderEnv();
  if (gone) return <><ColumnWord column={breakdown.column} gone /><Gone /></>;
  const parts = [
    ...(breakdown.bucket === null ? [] : [t(`desk.bucket.${breakdown.bucket}`)]),
    ...(def.bin_width === undefined ? [] : [t('desk.ranges_of').replace('{count}', formatNumber(def.bin_width))]),
    ...(def.running === true ? [t('desk.running')] : []),
  ];
  return <><ColumnWord column={breakdown.column} />{parts.length > 0 && `: ${parts.join(`${t('list.comma')} `)}`}</>;
}

export function SortWords({ sort, gone }: { sort: BuilderSort; gone: boolean }) {
  const env = useBuilderEnv();
  if (!gone) return sortWords(sort, sortTargets(env));
  return isResultRef(sort.by) ? <><span className="line-through decoration-1">{sortKey(sort.by).slice(2)}</span><Gone /></> : <><ColumnWord column={sort.by} gone /><Gone /></>;
}
