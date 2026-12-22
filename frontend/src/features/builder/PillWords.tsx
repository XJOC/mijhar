import type { BuilderBreakdown, BuilderCondition, BuilderMeasure, BuilderSort } from '../../api/builder';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { BuilderIcon } from './builderIcons';
import { presetOf } from './conditionModel';
import { fnWord } from './MeasurePanels';
import { outputs } from './outputNames';
import { Word } from './Pill';
import { isResultRef } from './refs';
import { Id, RefName } from './ui';

/** "Last 12 months" reads as "in last 12 months" after a joining word; Arabic has no case, so it is unchanged. */
function lowerFirst(text: string): string {
  return text.charAt(0).toLocaleLowerCase() + text.slice(1);
}

function FilterLabel({ name }: { name: string | null | undefined }) {
  const { filters } = useBuilderEnv();
  if (name === null || name === undefined) {
    return null;
  }
  return <span>{filters.find((filter) => filter.name === name)?.label ?? name}</span>;
}

function Values({ values }: { values: string[] }) {
  return (
    <>
      {values.map((value, index) => (
        <span key={value}>
          {index > 0 && <Word>{t('list.comma')} </Word>}
          <Id>{value}</Id>
        </span>
      ))}
    </>
  );
}

/** What a condition says after the column: "هو completed", "في آخر 12 شهراً", "من فلتر المدينة". */
function ConditionRest({ condition }: { condition: BuilderCondition }) {
  switch (condition.op) {
    case 'filter':
    case 'filter_month':
      return (
        <>
          <Word>{t('builder.from_filter')}</Word> <FilterLabel name={condition.filter} />
        </>
      );
    case 'filter_range':
      return (
        <>
          <Word>{t('builder.from_filter')}</Word> <FilterLabel name={condition.from} />
          {condition.from != null && condition.to != null && <Word> {t('builder.and')} </Word>}
          <FilterLabel name={condition.to} />
        </>
      );
    case 'last': {
      const preset = presetOf(condition);
      return (
        <>
          <Word>{t('builder.in')}</Word>{' '}
          {preset === null ? `${t('builder.last_n')} ${String(condition.count)} ${t(`builder.unit.${condition.unit}`)}` : lowerFirst(t(`builder.preset.${preset}`))}
        </>
      );
    }
    case 'between':
      return (
        <>
          <Word>{t('builder.op.between')}</Word> <Id>{condition.values[0] ?? ''}</Id> <Word>{t('builder.and')}</Word> <Id>{condition.values[1] ?? ''}</Id>
        </>
      );
    default:
      return 'values' in condition ? (
        <>
          <Word>{t(`builder.op.${condition.op}`)}</Word> <Values values={condition.values} />
        </>
      ) : (
        <Word>{t(`builder.op.${condition.op}`)}</Word>
      );
  }
}

/** The words of a condition pill. `gone` strikes the column and says "حُذف" in place of the words. */
export function ConditionWords({ condition, gone }: { condition: BuilderCondition; gone: boolean }) {
  const fromFilter = condition.op === 'filter' || condition.op === 'filter_range' || condition.op === 'filter_month';
  return (
    <>
      {fromFilter && <BuilderIcon name="funnel" className="text-muted" />}
      <RefName column={condition.column} struck={gone} />
      {gone ? <span className="text-down">{t('builder.gone')}</span> : <ConditionRest condition={condition} />}
    </>
  );
}

export function MeasureWords({ measure, gone }: { measure: BuilderMeasure; gone: boolean }) {
  return (
    <>
      <BuilderIcon name="sum" className="text-muted" />
      {measure.fn === 'count' ? (
        fnWord('count')
      ) : (
        <>
          <Word>{fnWord(measure.fn)}</Word> <RefName column={measure.column} struck={gone} />
          {gone && <span className="text-down">{t('builder.gone')}</span>}
        </>
      )}
    </>
  );
}

export function BreakdownWords({ breakdown, gone }: { breakdown: BuilderBreakdown; gone: boolean }) {
  return (
    <>
      <RefName column={breakdown.column} struck={gone} />
      {gone && <span className="text-down">{t('builder.gone')}</span>}
      {!gone && breakdown.bucket !== null && <Word>{t(`builder.by_bucket.${breakdown.bucket}`)}</Word>}
    </>
  );
}

export function SortWords({ sort, gone }: { sort: BuilderSort; gone: boolean }) {
  const { def, labels } = useBuilderEnv();
  const by = sort.by;
  return (
    <>
      <BuilderIcon name="sort" className="text-muted" />
      {isResultRef(by) ? <span>{outputs(def, labels).find((o) => o.as === by.result)?.words ?? by.result}</span> : <RefName column={by} struck={gone} />}
      {gone ? <span className="text-down">{t('builder.gone')}</span> : <Word>{t(sort.dir === 'desc' ? 'builder.sort_desc' : 'builder.sort_asc')}</Word>}
    </>
  );
}
