import { COMPARISONS, type Comparison, type BuilderJoin, type JoinKind } from '../../api/builder';
import { Icon } from '../../components/icons';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { NameSelect } from './Options';
import { questionTables } from './validateRefs';

export function JoinGlyph({ kind }: { kind: JoinKind }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 22" className="inline-block h-5 w-8 shrink-0 text-accent-text rtl:-scale-x-100">
      <circle cx="11" cy="11" r="9" fill="currentColor" fillOpacity={kind === 'left' ? 0.6 : 0} stroke="currentColor" />
      <circle cx="21" cy="11" r="9" fill="currentColor" fillOpacity={kind === 'right_outer' ? 0.6 : 0} stroke="currentColor" />
      <path d="M16 3.52a9 9 0 0 0 0 14.96 9 9 0 0 0 0-14.96" fill="currentColor" />
    </svg>
  );
}

const signs = { ...COMPARISONS, gte: '≥', lte: '≤', ne: '≠' };

type Pair = Pick<BuilderJoin, 'column' | 'ref_column' | 'comparison'>;
export function validKeys(join: BuilderJoin): boolean {
  const pairs = [join, ...(join.and ?? [])];
  return pairs.every(({ column, ref_column }) => !!column && !!ref_column)
    && new Set(pairs.map(({ column, ref_column, comparison }) => JSON.stringify([column, ref_column, comparison ?? 'eq']))).size === pairs.length;
}

export function JoinKeys({ join, change }: { join: BuilderJoin; change: (join: BuilderJoin) => void }) {
  const { def, schema } = useBuilderEnv();
  const sources = questionTables(def).slice(0, questionTables(def).indexOf(join.table));
  const names = (table: string) => schema.tables.find((t) => t.name === table)?.columns.map((c) => c.name) ?? [];
  const left = names(join.from);
  const right = names(join.table);
  const pairs = join.and ?? [];
  function update(index: number, patch: Partial<Pair>) {
    if (!index) change({ ...join, ...patch });
    else change({ ...join, and: pairs.map((p, i) => i === index - 1 ? { ...p, ...patch } : p) });
  }
  return (
    <fieldset className="join-keys flex min-w-0 shrink-0 flex-col gap-2 pb-2">
      <legend className="px-3 py-2 text-control font-medium">{t('builder.join_keys')}</legend>
      <NameSelect names={sources} label={t('builder.join_from_table')} value={join.from}
        onChange={(from) => change({ ...join, from, column: names(from)[0] ?? '', and: [] })} />
      {[join, ...pairs].map(({ column, ref_column, comparison }, index) => (
        <div key={index} className="grid gap-x-1.5 px-3 phone:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] phone:[direction:ltr] [&>div]:px-0 phone:[&>div]:row-span-2 phone:[&>div]:grid phone:[&>div]:grid-rows-subgrid">
          <NameSelect names={left} value={column} label={join.from} onChange={(next) => update(index, { column: next })} />
          <span dir="ltr" className="relative self-center justify-self-center phone:col-start-2 phone:row-start-2 phone:mb-1.5">
            <select className="h-field w-15 cursor-pointer appearance-none rounded-md border border-seam-strong bg-panel ps-2 pe-6 text-center font-medium text-ink max-phone:h-11"
              aria-label={t('builder.compare')} value={comparison ?? 'eq'}
              onChange={(event) => update(index, { comparison: event.target.value as Comparison })}>
              {Object.entries(signs).map(([key, op]) => <option key={key} value={key}>{op}</option>)}
            </select>
            <Icon name="chevronDown" size={16} className="pointer-events-none absolute end-1.5 top-1/2 -translate-y-1/2 text-ink-2" />
          </span>
          <NameSelect names={right} value={ref_column} label={join.table} onChange={(next) => update(index, { ref_column: next })} />
          {index > 0 && <button type="button" className="col-span-full justify-self-start text-label text-down"
            onClick={() => change({ ...join, and: pairs.filter((_, i) => i !== index - 1) })}>{t('builder.remove')}</button>}
        </div>
      ))}
      {!validKeys(join) && <p role="alert" className="px-3 text-label text-down">{t('builder.join_duplicate')}</p>}
      <Button className="mx-3 max-phone:h-11" disabled={pairs.length >= 9} onClick={() =>
        change({ ...join, and: [...pairs, { column: left[0] ?? '', ref_column: right[0] ?? '' }] })}>
        {t('builder.join_pair')}
      </Button>
    </fieldset>
  );
}
