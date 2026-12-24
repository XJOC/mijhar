import { useId, type ReactNode } from 'react';

import type { BuilderDef } from '../../api/builder';
import type { PivotLevels, PivotMeasure } from '../../api/types';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { HEADING } from './columnControls';
import { flatPivot, pivotAmounts, pivotSettings } from './pivotSettings';
import { toggleMoney } from './previewInput';
import type { TypeColumnsProps } from './typeColumns';

type Controls = Pick<TypeColumnsProps, 'visual' | 'onVisual'>;
type LevelControls = Controls & { levels: PivotLevels };
type PivotEditorProps = Controls & { builder?: BuilderDef | null; children?: ReactNode };

const OPTION = 'flex min-h-11 cursor-pointer items-center gap-2.5 text-control text-ink';
const INPUT = 'size-4 shrink-0 accent-accent';

function RowLevels({ visual, levels }: Pick<LevelControls, 'visual' | 'levels'>) {
  return (
    <dl className="flex min-w-0 flex-col gap-1 rounded-md bg-bg p-3 wrap-anywhere">
      <dt className={HEADING}>{t('pivotEditor.rows')}</dt>
      <dd>
        <ol className="list-decimal ps-5 text-control">
          {[visual.x, ...levels.children].map((name) => <li key={name}><bdi>{name}</bdi></li>)}
        </ol>
      </dd>
      <dt className={HEADING}>{t('rare.col')}</dt>
      <dd className="text-control"><bdi>{visual.col_col}</bdi></dd>
    </dl>
  );
}

function MeasureName({ measure }: { measure: PivotMeasure }) {
  return (
    <span className="min-w-0 wrap-anywhere">
      <bdi>{measure.as}</bdi> <span className="text-label text-ink-2">({t(`pivotEditor.${measure.fn}`)})</span>
    </span>
  );
}

function DefaultMeasure({ visual, levels, onVisual }: LevelControls) {
  const group = useId();
  const [first] = levels.measures;
  if (first && levels.measures.length === 1) {
    return (
      <div>
        <h3 className={HEADING}>{t('pivotEditor.default')}</h3>
        <p className="text-control"><MeasureName measure={first} /></p>
      </div>
    );
  }
  return (
    <fieldset className="min-w-0">
      <legend className={HEADING}>{t('pivotEditor.default')}</legend>
      {levels.measures.map((measure) => (
        <label key={measure.as} className={OPTION}>
          <input
            type="radio"
            name={group}
            value={measure.as}
            className={INPUT}
            checked={visual.y[0] === measure.as}
            onChange={() => onVisual({ ...visual, y: [measure.as] })}
          />
          <MeasureName measure={measure} />
        </label>
      ))}
    </fieldset>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <label className={OPTION}>
      <input type="checkbox" className={INPUT} checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {children}
    </label>
  );
}

function LevelOptions({ visual, levels, onVisual }: LevelControls) {
  const amounts = pivotAmounts(levels);
  const totals = visual.totals ?? { rows: true, cols: true };
  return (
    <>
      <RowLevels visual={visual} levels={levels} />
      <DefaultMeasure visual={visual} levels={levels} onVisual={onVisual} />
      {amounts.length > 0 && (
        <fieldset className="min-w-0">
          <legend className={HEADING}>{t('pivotEditor.money')}</legend>
          {amounts.map((name) => (
            <Check key={name} checked={visual.money.includes(name)} onChange={(on) => onVisual(toggleMoney(amounts, visual, name, on))}>
              <bdi className="min-w-0 wrap-anywhere">{name}</bdi>
            </Check>
          ))}
        </fieldset>
      )}
      <div className="border-t border-seam pt-2">
        <Check checked={totals.rows} onChange={(rows) => onVisual({ ...visual, totals: { ...totals, rows } })}>
          {t('pivotEditor.rowTotal')}
        </Check>
        <Check checked={totals.cols} onChange={(cols) => onVisual({ ...visual, totals: { ...totals, cols } })}>
          {t('pivotEditor.columnTotal')}
        </Check>
        <p className="text-label text-ink-2">{t('pivotEditor.totals')}</p>
      </div>
    </>
  );
}

export function PivotEditor({ builder, visual, onVisual, children }: PivotEditorProps) {
  const note = useId();
  const levels = visual.pivot_levels;
  const settings = pivotSettings(builder, visual);
  if (!levels && !settings) return children;
  if (!builder) return <p className="text-control text-ink-2">{t('pivotEditor.locked')}</p>;

  return (
    <>
      <div>
        <label className={OPTION}>
          <input
            type="checkbox"
            className={INPUT}
            checked={!!levels}
            aria-describedby={note}
            onChange={() => onVisual(!levels && settings ? settings.next : flatPivot(visual))}
          />
          <span className="text-body font-medium">{t('pivotEditor.enable')}</span>
        </label>
        <div id={note} className="text-label text-ink-2">
          {settings && <p>{t('pivotEditor.order')}</p>}
          <p>{t('pivotEditor.clicks')}</p>
          {visual.board_link && <p className="text-warn">{t('pivotEditor.removeLink')}</p>}
        </div>
      </div>
      {!levels && children}
      {levels && !settings && <p role="alert" className="text-control text-warn">{t('pivotEditor.incompatible')}</p>}
      {levels && settings && !settings.matches && (
        <>
          <p role="alert" className="text-control text-warn">{t('pivotEditor.changed')}</p>
          <Button className="min-h-11" onClick={() => onVisual(settings.next)}>{t('pivotEditor.update')}</Button>
        </>
      )}
      {levels && settings?.matches && <LevelOptions visual={visual} levels={levels} onVisual={onVisual} />}
    </>
  );
}
