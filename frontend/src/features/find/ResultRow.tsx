// One row of the search: what it is, its name with the matched letters, where
// it is, and its type at the end.
import { Fragment, type ReactNode } from 'react';

import { ChartTypeIcon } from '../../components/ChartTypeIcon';
import { Icon, type IconName } from '../../components/icons';
import { plural, t, type PluralBase } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { markParts } from '../dashboards/valueSearch';
import { CHART_TYPE_LABEL } from '../editor/chartTypes';
import { matchMarks } from './matching';
import type { Row } from './rows';

/** A count word with its number in the figures' face; "صف واحد" has no number to set. */
function Counted({ base, count }: { base: PluralBase; count: number }) {
  const pieces = plural(base, count, '{n}').split('{n}');
  return pieces.map((piece, index) => (
    <Fragment key={index}>
      {index > 0 && <span className="font-mono">{formatNumber(count)}</span>}
      {piece}
    </Fragment>
  ));
}

/** The connector from a dashboard to its card: through for a middle row, an elbow for the last. */
function Elbow({ last }: { last: boolean }) {
  return (
    <svg viewBox="0 0 20 40" preserveAspectRatio="none" aria-hidden="true" className="w-5 shrink-0 self-stretch text-seam-strong rtl:-scale-x-100">
      <path d={`M8 0V${last ? '20' : '40'}M8 20h9`} fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// Weight marks a match, not colour, which stays for the selection (DESIGN.md, Search).
function Marked({ name, words, mono }: { name: string; words: readonly string[]; mono: boolean }) {
  return markParts(name, matchMarks(name, words)).map((part, index) =>
    part.hit ? (
      <b key={index} className={`text-ink ${mono ? 'font-medium' : 'font-semibold'}`}>
        {part.text}
      </b>
    ) : (
      <Fragment key={index}>{part.text}</Fragment>
    ),
  );
}

interface Shape {
  lead?: ReactNode;
  icon: ReactNode;
  /** The name cell, ready to draw. */
  name: ReactNode;
  place?: ReactNode;
  kind?: ReactNode;
}

const icon = (name: IconName) => <Icon name={name} className="text-muted" />;

function Name({ text, words, muted = false, mono = false }: { text: string; words: readonly string[]; muted?: boolean; mono?: boolean }) {
  return (
    <bdi
      dir={mono ? 'ltr' : 'auto'}
      className={`min-w-0 max-w-full truncate group-aria-selected:text-ink ${muted ? 'text-muted' : 'text-ink-2'} ${mono ? 'font-mono text-figure' : ''}`}
    >
      <Marked name={text} words={words} mono={mono} />
    </bdi>
  );
}

function folderPlace(row: Extract<Row, { kind: 'folder' }>): ReactNode {
  return (
    <>
      {row.location !== '' && `${row.location} · `}
      <Counted base="browse.dashboards_count" count={row.dashboards} />
    </>
  );
}

function tableKind(row: Extract<Row, { kind: 'table' }>): ReactNode {
  if (row.approxRows === undefined) {
    return t('find.kind_table');
  }
  return row.approxRows === null ? t('builder.view') : <Counted base="table.rows" count={row.approxRows} />;
}

function shapeOf(row: Row, words: readonly string[], retrying: boolean): Shape {
  switch (row.kind) {
    case 'dashboard':
      return { icon: icon('grid'), name: <Name text={row.name} words={words} muted={row.context} />, place: row.location, kind: t('find.kind_dashboard') };
    case 'card':
      return {
        lead: <Elbow last={row.last} />,
        icon: <ChartTypeIcon type={row.chartType} className="text-muted" />,
        name: (
          <>
            <Name text={row.name} words={words} />
            <span className="sr-only">{t('find.in_dashboard').replace('{name}', row.dashboardName)}</span>
          </>
        ),
        kind: t(row.chartType === 'kpi' ? 'find.kind_kpi' : CHART_TYPE_LABEL[row.chartType]),
      };
    case 'question':
      return { icon: <ChartTypeIcon type={row.chartType} className="text-muted" />, name: <Name text={row.name} words={words} />, place: row.location, kind: t('find.kind_question') };
    case 'more':
      return { lead: <Elbow last />, icon: null, name: <span className="text-label text-accent-text">{plural('find.more', row.count, formatNumber(row.count))}</span> };
    case 'folder':
      return { icon: icon('folder'), name: <Name text={row.name} words={words} />, place: folderPlace(row), kind: t(row.project ? 'find.kind_project' : 'find.kind_folder') };
    case 'table':
      return { icon: icon('table'), name: <Name text={row.name} words={words} mono />, place: row.location, kind: tableKind(row) };
    case 'unavailable':
      return {
        icon: <Icon name="warn" className="text-warn" />,
        name: <span className="text-ink-2 text-pretty">{t('find.unavailable').replace('{name}', row.name)}</span>,
        kind: <span className="text-accent-text">{retrying ? t('widget.refreshing') : t('action.retry')}</span>,
      };
  }
}

interface ResultRowProps {
  row: Row;
  id: string;
  /** The words typed, whose letters the name weights. */
  words: readonly string[];
  active: boolean;
  /** The index is being asked for again. */
  retrying: boolean;
  onHover: () => void;
  onChoose: () => void;
}

export function ResultRow({ row, id, words, active, retrying, onHover, onChoose }: ResultRowProps) {
  const shape = shapeOf(row, words, retrying);
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      // Movement, not entry: a list scrolled by the keys must not hand the selection to the resting pointer.
      onMouseMove={active ? undefined : onHover}
      onClick={onChoose}
      className="group flex min-h-10 cursor-pointer items-center gap-2.5 px-4 text-control aria-selected:bg-panel-2 aria-selected:shadow-[inset_0_0_0_1px_var(--color-accent)] max-phone:min-h-12"
    >
      {shape.lead}
      {shape.icon}
      <span className="flex min-w-0 flex-1 items-center gap-2.5 max-phone:flex-col max-phone:items-start max-phone:gap-0 max-phone:py-1">
        {shape.name}
        {shape.place !== undefined && shape.place !== '' && (
          <span className="max-w-2/5 shrink-0 truncate text-label text-muted max-phone:max-w-full max-phone:text-label-small">{shape.place}</span>
        )}
      </span>
      {shape.kind !== undefined && <span className="shrink-0 text-label-small text-muted">{shape.kind}</span>}
    </div>
  );
}
