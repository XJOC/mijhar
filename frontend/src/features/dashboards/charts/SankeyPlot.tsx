import { useMemo, useState, type KeyboardEvent } from 'react';

import { FLOATING } from '../../../components/menu';
import { language, t } from '../../../i18n';
import { fill, stepIndex } from '../drill';
import { useMarks, type Marks } from '../drillContext';
import { formatFigure } from './figure';
import { formatShare } from './format';
import { Figure } from './kpiParts';
import { decimalText } from './pivotTotals';
import { balance, nodeValue, type Flow, type FlowNode } from './sankey';
import { BAR, type NodeBox, type Ribbon, type SankeyLayout } from './sankeyLayout';
import type { Size } from './useSize';

interface PlotProps {
  layout: SankeyLayout;
  size: Size;
  summary: string;
  money: boolean;
  source: string | null;
}

type Highlight = FlowNode | Flow | null;

function connected(flow: Flow, lit: Highlight) {
  return flow === lit || flow.source === lit || flow.target === lit;
}

function related(node: FlowNode, lit: Highlight) {
  if (!lit || node === lit) return true;
  if ('source' in lit) return connected(lit, node);
  return node.incoming.some((e) => e.source === lit) || node.outgoing.some((e) => e.target === lit);
}

interface DrawingProps {
  layout: SankeyLayout;
  summary: string;
  lit: Highlight;
  hover: (next: Highlight) => void;
}

function Drawing({ layout, summary, lit, hover }: DrawingProps) {
  return (
    <svg className="absolute inset-0 size-full rtl:-scale-x-100" role="img" aria-label={summary}>
      {layout.ribbons.map(({ flow, path }, i) => (
        <path
          key={i}
          d={path}
          className="fill-series-1"
          fillOpacity={!lit ? 0.26 : connected(flow, lit) ? 0.6 : 0.1}
          onPointerEnter={() => hover(flow)}
          onPointerLeave={() => hover(null)}
        />
      ))}
      {layout.boxes.map(({ node, x, y, height }) => (
        <rect key={node.name} x={x} y={y} width={BAR} height={height} rx={1.5}
          className={related(node, lit) ? 'fill-series-1' : 'fill-seam-strong'} />
      ))}
    </svg>
  );
}

function Label({ box, layout, money }: { box: NodeBox; layout: SankeyLayout; money: boolean }) {
  if (!box.label) return null;
  const { node, x, center, height } = box;
  const start = !node.incoming.length;
  const middle = !start && node.outgoing.length > 0;
  const width = (middle ? layout.step - BAR : layout.gutter) - 8;
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute -translate-y-1/2 text-label text-ink ${start ? 'text-end' : 'text-start'}`}
      style={{
        insetInlineStart: start ? 0 : x + BAR + 8, width, top: center,
        textShadow: middle ? '0 0 3px var(--color-panel), 0 0 3px var(--color-panel)' : undefined,
      }}
    >
      <bdi className="block truncate">{node.name}</bdi>
      {height >= 26 && (
        <span className="block truncate font-figure text-figure-small text-muted">
          <bdi dir="ltr"><Figure cell={nodeValue(node)} money={money} /></bdi>
        </span>
      )}
    </span>
  );
}

function NodeTip({ box, hint, money }: { box: NodeBox; hint: string | null; money: boolean }) {
  const { node } = box;
  const input = decimalText(node.input);
  const output = decimalText(node.output);
  return (
    <>
      <bdi>{node.name}</bdi>
      {input && output && balance(node) !== 0 ? (
        <>
          <span>{t('sankey.incoming')} <bdi dir="ltr"><Figure cell={input} money={money} /></bdi></span>
          <span>{t('sankey.outgoing')} <bdi dir="ltr"><Figure cell={output} money={money} /></bdi></span>
        </>
      ) : <bdi dir="ltr" className="font-figure"><Figure cell={nodeValue(node)} money={money} /></bdi>}
      {hint && <span className="border-t border-seam pt-1.5 text-label-small text-muted">{hint}</span>}
    </>
  );
}

function FlowTip({ ribbon, money }: { ribbon: Ribbon; money: boolean }) {
  const { source, target, cell, weight } = ribbon.flow;
  const share = formatShare(weight / Number(decimalText(source.output)));
  return (
    <>
      <span>{fill(t('sankey.between'), { from: source.name, to: target.name })}</span>
      <bdi dir="ltr" className="font-figure"><Figure cell={cell} money={money} /></bdi>
      <span className="text-label-small text-muted">{fill(t('sankey.share'), { share })}</span>
    </>
  );
}

interface TipProps extends PlotProps {
  active: Highlight;
  marks: Marks;
}

function Tip({ active, layout, size, money, marks }: TipProps) {
  const index = layout.boxes.findIndex((box) => box.node === active);
  const box = layout.boxes[index];
  const ribbon = layout.ribbons.find(({ flow }) => flow === active);
  if (!box && !ribbon) return null;
  const top = box ? box.center : ribbon ? (ribbon.start + ribbon.end + ribbon.thickness) / 2 : 0;
  const nearEnd = box && box.x > size.width / 2;
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute z-10 flex max-w-2/3 flex-col gap-1 ${FLOATING} px-2.75 py-2.25 text-label text-ink-2 wrap-anywhere ${nearEnd ? 'start-0' : 'end-0'} ${top < size.height / 2 ? 'bottom-0' : 'top-0'}`}
    >
      {box && <NodeTip box={box} hint={marks.hint(index)} money={money} />}
      {ribbon && <FlowTip ribbon={ribbon} money={money} />}
    </div>
  );
}

function navigate(event: KeyboardEvent<HTMLDivElement>) {
  const items = event.currentTarget.querySelectorAll('button');
  const current = [...items].findIndex((item) => item === event.target);
  if (current < 0) return;
  let key = event.key;
  if (language.dir === 'rtl') {
    if (key === 'ArrowLeft') key = 'ArrowRight';
    else if (key === 'ArrowRight') key = 'ArrowLeft';
  }
  const next = stepIndex(key, current, items.length, 'y') ?? stepIndex(key, current, items.length, 'x');
  if (next === null) return;
  event.preventDefault();
  items[next]?.focus();
}

interface HitProps {
  box: NodeBox;
  marks: Marks;
  index: number;
  current: boolean;
  focus: (node: FlowNode | null) => void;
  hover: (node: FlowNode | null) => void;
  pin: () => void;
  pinned: boolean;
}

function Hit({ box, marks, index, current, focus, hover, pin, pinned }: HitProps) {
  const { node } = box;
  const target = marks.target(index);
  const value = formatFigure(nodeValue(node));
  return (
    <button
      type="button"
      className="absolute cursor-pointer rounded-hair"
      style={{ insetInlineStart: box.x - 3, width: BAR + 6, top: box.center, height: Math.max(6, box.height), transform: 'translateY(-50%)' }}
      tabIndex={current ? 0 : -1}
      aria-label={target ? marks.label(index, node.name, value) : `${node.name} ${value}`}
      aria-pressed={pinned}
      aria-haspopup={marks.menu(index) ? 'menu' : undefined}
      aria-current={marks.lit(index) ? 'true' : undefined}
      data-mark={target ? true : undefined}
      data-value={target?.value}
      onPointerEnter={(event) => { if (event.pointerType !== 'touch') hover(node); }}
      onPointerLeave={() => hover(null)}
      onFocus={() => focus(node)}
      onBlur={() => focus(null)}
      onClick={(event) => {
        pin();
        if (target) marks.pick(index, event.nativeEvent, event.currentTarget, value);
      }}
    />
  );
}

export function SankeyPlot(props: PlotProps) {
  const { layout, source, summary, money } = props;
  const { boxes } = layout;
  // Only first-layer nodes can be marks. Their order follows the final layout, not the original rows.
  const roots = useMemo(() => ({
    columns: source ? [source] : [],
    rows: boxes.filter(({ node }) => !node.layer).map(({ node }) => [node.name]),
    truncated: false,
  }), [boxes, source]);
  const marks = useMarks(roots, source);
  const [hover, setHover] = useState<Highlight>(null);
  const [focused, setFocused] = useState<FlowNode | null>(null);
  const [pin, setPin] = useState<FlowNode | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const selected = boxes.findIndex(({ node }) => node.name === last);
  const tab = selected >= 0 ? selected : marks.start;
  const selectedMark = hover ?? focused ?? pin;
  const active = boxes.some(({ node }) => node === selectedMark) || layout.ribbons.some(({ flow }) => flow === selectedMark)
    ? selectedMark : null;
  const lit = active ?? boxes[marks.litIndex ?? -1]?.node ?? null;
  return (
    <div className="absolute inset-0" onKeyDown={(event) => {
      if (event.key === 'Escape') { setPin(null); setFocused(null); setHover(null); }
      else navigate(event);
    }}>
      <Drawing layout={layout} summary={summary} lit={lit} hover={setHover} />
      {boxes.map((box) => (
        <Label key={box.node.name} layout={layout} box={box} money={money} />
      ))}
      {boxes.map((box, index) => (
        <Hit
          key={box.node.name}
          box={box}
          index={index}
          current={tab === index}
          marks={marks}
          pinned={box.node === pin}
          focus={(node) => { setFocused(node); if (node) setLast(node.name); }}
          hover={setHover}
          pin={() => { setPin(pin === box.node ? null : box.node); setFocused(null); }}
        />
      ))}
      {active && <Tip {...props} active={active} marks={marks} />}
    </div>
  );
}
