import type { BuilderJoin, JoinKind } from '../../api/builder';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { useBuilderEnv } from './BuilderContext';
import { NameSelect } from './Options';
import { questionTables } from './validateRefs';

export function JoinGlyph({ kind }: { kind: JoinKind }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 22" className="inline-block h-5 w-8 shrink-0 text-accent-text rtl:-scale-x-100">
      <circle cx="11" cy="11" r="9" fill="currentColor" fillOpacity={kind === 'left' ? 0.6 : 0} stroke="currentColor" />
      <circle cx="21" cy="11" r="9" fill="none" stroke="currentColor" />
      <path d="M16 3.52a9 9 0 0 0 0 14.96 9 9 0 0 0 0-14.96" fill="currentColor" />
    </svg>
  );
}

type Pair = Pick<BuilderJoin, 'column' | 'ref_column'>;
export function validKeys(join: BuilderJoin): boolean {
  const pairs = [join, ...(join.and ?? [])];
  return pairs.every(({ column, ref_column }) => !!column && !!ref_column)
    && new Set(pairs.map(({ column, ref_column }) => JSON.stringify([column, ref_column]))).size === pairs.length;
}

export function JoinKeys({ join, change }: { join: BuilderJoin; change: (join: BuilderJoin) => void }) {
  const { def, schema } = useBuilderEnv();
  const sources = questionTables(def).slice(0, questionTables(def).indexOf(join.table));
  const names = (table: string) => schema.tables.find((t) => t.name === table)?.columns.map((c) => c.name) ?? [];
  const left = names(join.from);
  const right = names(join.table);
  const pairs = join.and ?? [];
  function update(index: number, pair: Pair) {
    if (!index) change({ ...join, column: pair.column, ref_column: pair.ref_column });
    else change({ ...join, and: pairs.map((p, i) => i === index - 1 ? pair : p) });
  }
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="px-3 py-2 text-control font-medium">{t('builder.join_keys')}</legend>
      <NameSelect names={sources} label={t('builder.join_from_table')} value={join.from}
        onChange={(from) => change({ ...join, from, column: names(from)[0] ?? '', and: [] })} />
      {[join, ...pairs].map(({ column, ref_column }, index) => (
        <div key={index} className="grid grid-cols-2 [&>div]:min-w-0">
          <NameSelect names={left} value={column} label={join.from} onChange={(next) => update(index, { column: next, ref_column })} />
          <NameSelect names={right} value={ref_column} label={join.table} onChange={(next) => update(index, { column, ref_column: next })} />
          {index > 0 && <button type="button" className="px-3 text-start text-label text-down"
            onClick={() => change({ ...join, and: pairs.filter((_, i) => i !== index - 1) })}>{t('builder.remove')}</button>}
        </div>
      ))}
      {!validKeys(join) && <p role="alert" className="px-3 text-label text-down">{t('builder.join_duplicate')}</p>}
      <Button className="mx-3" disabled={pairs.length >= 9} onClick={() =>
        change({ ...join, and: [...pairs, { column: left[0] ?? '', ref_column: right[0] ?? '' }] })}>
        {t('builder.join_pair')}
      </Button>
    </fieldset>
  );
}
