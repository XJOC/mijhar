import { useId, useState } from 'react';

import type { VisualConfig } from '../../../api/types';
import { Icon } from '../../../components/icons';
import { RiyalSymbol } from '../../../components/Riyal';
import { t } from '../../../i18n';
import { pivotLevelNumber, togglePivotRow, visiblePivotRows } from './pivotLevelGrid';
import type { PivotMember, PivotNode, PivotTree } from './pivotLevels';

type Props = {
  tree: PivotTree;
  title?: string;
  levels?: readonly string[];
  money?: boolean;
  totals?: VisualConfig['totals'];
};

// The names stay beside the figures, except where they would leave no room for one.
const FIRST = 'min-w-32 text-start @3xs:sticky @3xs:start-0';
const TOTAL = 'border-s border-seam-strong font-semibold text-ink';
const NUMBER = 'whitespace-nowrap px-3.5 py-2.5 text-end font-mono text-figure tabular-nums @max-sm:px-2';

function memberLabel(member: PivotMember) {
  if (member.id === null) return t('pivotGrid.missing');
  return member.label?.trim() ? member.label : t('pivotGrid.unnamed');
}

function Header({ tree, levels, money, combined }: Pick<Props, 'tree' | 'levels' | 'money'> & { combined: boolean }) {
  return (
    <thead className="sticky top-0 z-1 bg-panel-2 text-label text-muted">
      <tr className="[&>th]:border-b [&>th]:border-seam [&>th]:px-3.5 [&>th]:py-2 @max-sm:[&>th]:px-2">
        <th scope="col" className={`${FIRST} bg-panel-2 font-medium`}>
          <span className="inline-block max-w-64 wrap-anywhere">
            {levels?.length ? levels.map((level, i) => (
              <span key={i}>{i > 0 && ' / '}<bdi>{level}</bdi></span>
            )) : t('pivotGrid.place')}
            {money && <> <RiyalSymbol /></>}
          </span>
        </th>
        {tree.channels.map((channel, i) => (
          <th scope="col" key={i} className="min-w-16 text-end font-medium">
            {/* The grid scrolls sideways, so a column is as wide as its longest word up to this limit. */}
            <bdi className="inline-block max-w-48 break-words">{memberLabel(channel)}</bdi>
          </th>
        ))}
        {combined && <th scope="col" className={`text-end ${TOTAL}`}>{t('pivotGrid.total')}</th>}
      </tr>
    </thead>
  );
}

function Value({ value }: { value: string | null }) {
  return value === null
    ? <span role="img" aria-label={t('pivot.none')} className="text-muted">—</span>
    : <bdi dir="ltr">{pivotLevelNumber(value)}</bdi>;
}

function Cells({ node, combined }: { node: PivotNode; combined: boolean }) {
  return (
    <>
      {node.cells.map((value, i) => <td className={NUMBER} key={i}><Value value={value} /></td>)}
      {combined && <td className={`${NUMBER} ${TOTAL}`}><Value value={node.total ?? null} /></td>}
    </>
  );
}

function RowHeading({ node, expanded, toggle }: { node: PivotNode; expanded: boolean; toggle: () => void }) {
  const path = node.path.map(memberLabel);
  const name = path.at(-1);
  const inset = path.length === 1 ? '' : path.length === 2 ? 'ps-4' : 'ps-8';
  return (
    <th scope="row" className={`${FIRST} bg-panel px-3.5 py-1 text-ink @max-sm:px-2`}>
      <div className={`max-w-64 wrap-anywhere ${inset}`}>
        {node.children.length ? (
          <button
            type="button"
            aria-label={path.join(' / ')}
            aria-expanded={expanded}
            onClick={toggle}
            className="max-phone:scroll-mt-16 max-[320px]:scroll-mt-28 flex min-h-11 w-full min-w-11 cursor-pointer items-center gap-1.5 rounded-sm text-start font-medium hover:bg-panel-2"
          >
            <Icon
              name={expanded ? 'chevronDown' : 'chevronForward'}
              size={16}
              className={expanded ? 'text-accent-text' : 'text-accent-text rtl:-scale-x-100'}
            />
            <bdi>{name}</bdi>
          </button>
        ) : (
          <span className="block ps-5 font-normal text-ink-2">
            {path.length > 1 && <span className="sr-only">{path.slice(0, -1).join(' / ')} / </span>}
            <bdi>{name}</bdi>
          </span>
        )}
      </div>
    </th>
  );
}

function Footer({ root, combined }: { root: PivotNode; combined: boolean }) {
  return (
    <tfoot className="bg-panel-2 font-semibold text-ink">
      <tr className="[&>*]:border-t [&>*]:border-seam-strong">
        <th scope="row" className={`${FIRST} bg-panel-2 px-3.5 py-2.5 @max-sm:px-2`}>{t('pivotGrid.fullScope')}</th>
        <Cells node={root} combined={combined} />
      </tr>
    </tfoot>
  );
}

export function PivotLevelsGrid({ tree, title, levels, money, totals }: Props) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const noteId = useId();
  const rows = visiblePivotRows(tree.root, open);
  const combined = totals?.rows !== false && tree.hasTotals;
  const missingTotals = totals?.rows !== false && !tree.hasTotals;
  const footer = totals?.cols !== false;
  const gaps = (node: PivotNode) => node.cells.includes(null) || (combined && node.total === null);
  const showGap = rows.some(gaps) || (footer && gaps(tree.root));
  const label = title ? `${title} · ${tree.metric}` : tree.metric;

  return (
    <div className="@container flex min-w-0 flex-col gap-2">
      {missingTotals && <p role="status" className="text-body text-ink">{t('pivotGrid.noTotals')}</p>}
      <div
        role="region"
        aria-label={label}
        tabIndex={0}
        // A row the keyboard reaches stops under the header, not behind it.
        className="max-h-96 scroll-pt-24 overflow-auto rounded-md border border-seam focus-visible:-outline-offset-2"
      >
        <table
          className="w-full border-separate border-spacing-0 text-control"
          aria-label={label}
          aria-describedby={showGap ? noteId : undefined}
        >
          <Header tree={tree} levels={levels} money={money} combined={combined} />
          <tbody className="text-ink-2">
            {rows.map(node => (
              <tr key={node.key} className="hover:[&>*]:bg-panel-2 [&>*]:border-b [&>*]:border-grid">
                <RowHeading
                  node={node}
                  expanded={open.has(node.key)}
                  toggle={() => setOpen(previous => togglePivotRow(tree.root, previous, node.key))}
                />
                <Cells node={node} combined={combined} />
              </tr>
            ))}
          </tbody>
          {footer && <Footer root={tree.root} combined={combined} />}
        </table>
      </div>
      {showGap && <p id={noteId} className="text-label text-ink-2">{t('pivotGrid.gap')}</p>}
    </div>
  );
}
