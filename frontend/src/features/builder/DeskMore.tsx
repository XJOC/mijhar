import { useRef, useState, type ReactNode } from 'react';

import type { BuilderDef } from '../../api/builder';
import { Button } from '../../components/Button';
import { Icon, type IconName } from '../../components/icons';
import { Popover, popoverItemClass } from '../../components/Popover';
import { t } from '../../i18n';
import { NAMED_ACTION } from '../dashboards/cardTools';
import { formatNumber } from '../dashboards/charts/format';
import { useBuilderEnv } from './BuilderContext';
import { hasSummary } from './defOps';
import { displayName, tableLabel } from './labels';
import { ROW_TITLE } from './RowDrop';
import { SamplePanel } from './StagePreview';
import { stageQuery } from './stageQuery';
import { depth, nextStage } from './stages';

/** A row of the editor's own in "المزيد": the question's filters, the rows behind a mark, a file of the answer. */
export interface MoreEntry {
  key: string;
  icon: IconName;
  label: string;
  /** Shown beside the label when not zero. */
  count?: number;
  disabled?: boolean;
  onPick: () => void;
}

interface Sample {
  title: string;
  query: BuilderDef;
  anchor: HTMLElement;
}

interface DeskMoreProps {
  /** The editor's rows, in the groups they are read in. */
  entries: readonly (readonly MoreEntry[])[];
  /** A part of the question is gone, so it cannot go on to another stage. */
  blocked: boolean;
  folded: boolean;
  onFold: () => void;
}

const ITEM = `${popoverItemClass} max-phone:h-11`;

/** The steps a sample can be read after, each by name. */
function useSampleSteps(): { key: string; label: string; query: BuilderDef }[] {
  const { def, labels } = useBuilderEnv();
  const after = (step: string) => t('desk.preview_after').replace('{step}', step);
  return [
    { key: 'source', label: after(t('builder.step.data')), query: stageQuery(def, 'source') },
    ...def.joins.map((join, index) => ({
      key: `join:${join.table}`,
      label: t('desk.preview_join').replace('{table}', displayName(tableLabel(labels, join.table), join.table).text),
      query: stageQuery(def, index),
    })),
    ...(def.conditions.length ? [{ key: 'filter', label: after(t(ROW_TITLE.condition)), query: stageQuery(def, 'filter') }] : []),
    ...(hasSummary(def) ? [{ key: 'summary', label: after(t(ROW_TITLE.measure)), query: stageQuery(def, 'summary') }] : []),
  ];
}

function NextStage({ close }: { close: () => void }) {
  const { def, schema, onDef } = useBuilderEnv();
  const [error, setError] = useState(false);
  const full = depth(def) >= 5;
  const advance = () => {
    const next = nextStage(def, schema);
    if (!next) {
      setError(true);
      return;
    }
    onDef?.(next);
    close();
  };
  return (
    <>
      {!full && <button type="button" className={ITEM} onClick={advance}><Icon name="plus" size={18} />{t('builder.next_stage')}</button>}
      {(error || full) && <p role="status" className="max-w-64 px-2.5 py-1 text-label text-muted">{t(full ? 'builder.stage_limit' : 'builder.stage_invalid')}</p>}
    </>
  );
}

/** Which stage a later one is, and the way back to the one before. */
export function StageLine() {
  const { def, onDef } = useBuilderEnv();
  const previous = def.source;
  if (!previous) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 px-6 pt-2 text-label max-phone:px-4">
      <span className="font-semibold">{t('builder.stage').replace('{n}', formatNumber(depth(def)))}</span>
      <Button title={t('builder.previous_hint')} onClick={() => onDef?.(previous)}>{t('builder.previous_stage')}</Button>
    </div>
  );
}

function Group({ children }: { children: ReactNode }) {
  return <div className="mt-1 border-t border-seam pt-1 first:mt-0 first:border-t-0 first:pt-0">{children}</div>;
}

type ItemsProps = DeskMoreProps & { close: () => void; onSample: (title: string, query: BuilderDef) => void };

function Items({ entries, blocked, folded, onFold, close, onSample }: ItemsProps) {
  const steps = useSampleSteps();
  const pick = (run: () => void) => () => {
    close();
    run();
  };
  return (
    <>
      {entries.filter((group) => group.length > 0).map((group) => (
        <Group key={group[0]?.key}>
          {group.map((entry) => (
            <button key={entry.key} type="button" disabled={entry.disabled} className={ITEM} onClick={pick(entry.onPick)}>
              <Icon name={entry.icon} size={18} />
              {entry.label}
              {entry.count !== undefined && entry.count > 0 && <span className="font-figure text-figure-small text-muted">{formatNumber(entry.count)}</span>}
            </button>
          ))}
        </Group>
      ))}
      {!blocked && <Group><NextStage close={close} /></Group>}
      <Group>
        {steps.map((step) => (
          <button key={step.key} type="button" aria-haspopup="dialog" className={ITEM} onClick={pick(() => onSample(step.label, step.query))}>
            <Icon name="eye" size={18} />{step.label}
          </button>
        ))}
      </Group>
      <Group>
        <button type="button" className={ITEM} onClick={pick(onFold)}>
          <Icon name="chevronDown" size={18} className={folded ? '' : 'rotate-180'} />{t(folded ? 'builder.expand' : 'builder.fold')}
        </button>
      </Group>
    </>
  );
}

/** "المزيد": what a question needs now and then, each by its name. */
export function DeskMore(props: DeskMoreProps) {
  const root = useRef<HTMLDivElement>(null);
  const [sample, setSample] = useState<Sample | null>(null);
  const open = (title: string, query: BuilderDef) => {
    const anchor = root.current?.querySelector('button');
    if (anchor) setSample({ title, query, anchor });
  };
  return (
    <div ref={root} data-more>
      <Popover
        sheet
        returnFocus
        align="end"
        triggerClassName={NAMED_ACTION}
        trigger={<><Icon name="more" />{t('desk.more')}</>}
      >
        {(close) => <Items {...props} close={close} onSample={open} />}
      </Popover>
      {sample && <SamplePanel {...sample} onClose={() => setSample(null)} />}
    </div>
  );
}
