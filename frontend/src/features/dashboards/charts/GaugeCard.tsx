import type { QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { useOnStage } from './BarList';
import { ChartProblemView } from './ChartProblemView';
import { formatNumber } from './format';
import { arcPath, arcPoint, computeGauge, gaugeGeometry, type BandTone, type Gauge, type GaugeGeometry } from './gauge';
import { KpiFigure } from './kpiParts';
import { gaugeText } from './readerText';
import { useSize } from './useSize';

interface GaugeCardProps {
  result: QueryResult;
  visual: VisualConfig;
  /** The card's title, for the sentence screen readers get. */
  title: string;
  /** The card's height in board rows. */
  rows: number;
}

const TONE_TEXT: Record<BandTone, string> = { bad: 'text-down', warn: 'text-warn', good: 'text-up' };
const TONE_STROKE: Record<BandTone, string> = { bad: 'stroke-down', warn: 'stroke-warn', good: 'stroke-up' };
const TONE_FILL: Record<BandTone, string> = { bad: 'bg-down', warn: 'bg-warn', good: 'bg-up' };

// The three bands sit just outside the arc, a hairline apart at the boundaries.
const RING_GAP = 5;
const BREAK = 0.008;

interface DialProps {
  gauge: Gauge;
  geo: GaugeGeometry;
  width: number;
}

const STAGE_WORD = 'in-[.answer-stage]:text-[length:clamp(var(--text-label),2cqi,22px)]';

/** The track, the three-band scale around it (only the band the value is in is tinted), the value arc and its tick. */
function DialShapes({ gauge, geo, width }: DialProps) {
  const centre = { x: width / 2, y: geo.centreY };
  const ring = geo.radius + geo.stroke / 2 + RING_GAP;
  const span = gauge.max - gauge.min;
  const edges = [0, (gauge.cuts[0] - gauge.min) / span, (gauge.cuts[1] - gauge.min) / span, 1] as const;
  const tick = gauge.valueNumber === null ? null : [arcPoint(centre, geo.radius - geo.stroke / 2, gauge.fraction), arcPoint(centre, ring + 3, gauge.fraction)];
  return (
    <>
      <path d={arcPath(centre, geo.radius, 0, 1)} fill="none" className="stroke-grid" strokeWidth={geo.stroke} />
      {gauge.bands.map((band, index) => {
        const from = (edges[index] ?? 0) + (index === 0 ? 0 : BREAK);
        const to = (edges[index + 1] ?? 1) - (index === 2 ? 0 : BREAK);
        const current = index === gauge.band;
        return (
          <path key={band.name} d={arcPath(centre, ring, from, to)} fill="none" className={current ? TONE_STROKE[band.tone] : 'stroke-prev'} strokeWidth={current ? 4 : 2} />
        );
      })}
      {gauge.fraction > 0 && <path d={arcPath(centre, geo.radius, 0, Math.max(gauge.fraction, 0.004))} fill="none" className="stroke-series-1" strokeWidth={geo.stroke} />}
      {tick !== null && tick[0] !== undefined && tick[1] !== undefined && (
        <line x1={tick[0].x} y1={tick[0].y} x2={tick[1].x} y2={tick[1].y} className="stroke-ink" strokeWidth={2} strokeLinecap="round" />
      )}
    </>
  );
}

/** The range's two ends under the arc, and from 120px tall each boundary just outside the ring. */
function DialLabels({ gauge, geo, width }: DialProps) {
  const centre = { x: width / 2, y: geo.centreY };
  const ring = geo.radius + geo.stroke / 2 + RING_GAP;
  const label = 'fill-muted font-figure text-figure-small';
  return (
    <>
      {geo.labelCuts &&
        gauge.cuts.map((cut) => {
          const at = arcPoint(centre, ring + 11, (cut - gauge.min) / (gauge.max - gauge.min));
          return (
            <text key={cut} x={at.x} y={at.y + 4} textAnchor="middle" className={label}>
              {formatNumber(cut)}
            </text>
          );
        })}
      <text x={centre.x - geo.radius} y={centre.y + 16} textAnchor="middle" className={label}>
        {formatNumber(gauge.min)}
      </text>
      <text x={centre.x + geo.radius} y={centre.y + 16} textAnchor="middle" className={label}>
        {formatNumber(gauge.max)}
      </text>
    </>
  );
}

/** Inside the arc: the figure, and under it the band's name in its colour or the word for a value past an end. */
function Inside({ gauge, geo, width, stage }: DialProps & { stage: boolean }) {
  const band = gauge.band === null ? undefined : gauge.bands[gauge.band];
  const lowered = geo.radius < 70 ? 8 : 0;
  // A big arc holds a bigger figure, so the block starts higher inside it.
  const lift = stage ? geo.radius * 0.42 : 52;
  const word = gauge.beyond === null ? band?.name : gauge.beyond === 'above' ? 'gauge.above_max' : 'gauge.below_min';
  return (
    <div
      className="@container absolute flex -translate-x-1/2 flex-col items-center text-center whitespace-nowrap"
      // A container as wide as the arc's opening, so a long amount shrinks to stay inside it.
      style={{ insetInlineStart: width / 2, width: 2 * (geo.radius - geo.stroke), top: geo.centreY - Math.min(geo.radius - geo.stroke - lowered, lift) }}
    >
      <KpiFigure cell={gauge.value} money={gauge.money} centred />
      {word !== undefined && band !== undefined && <span className={`text-label font-medium ${STAGE_WORD} ${TONE_TEXT[band.tone]}`}>{t(word)}</span>}
    </div>
  );
}

/** The three bands with their ranges; the current one takes its state colour and its name in ink. */
function Key({ gauge, beside }: { gauge: Gauge; beside: boolean }) {
  return (
    <ul className={`flex gap-1 text-label text-muted ${STAGE_WORD} ${beside ? 'flex-col' : 'mt-2 flex-row flex-wrap justify-center gap-x-4 gap-y-0.5'}`}>
      {gauge.bands.map((band, index) => {
        const current = index === gauge.band;
        return (
          <li key={band.name} aria-current={current ? 'true' : undefined} className={`flex items-center gap-2 ${current ? 'font-medium text-ink' : ''}`}>
            <i aria-hidden="true" className={`size-2 rounded-hair ${current ? TONE_FILL[band.tone] : 'bg-prev'}`} />
            {t(band.name)}
            <span dir="ltr" className={`font-figure text-figure-small ${beside ? 'ms-auto' : ''}`}>
              {formatNumber(band.from)}–{formatNumber(band.to)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

// A key under the arc, one row of three, takes about this much height.
const KEY_ROOM = 56;
const BESIDE_WIDTH = 400;

function Body({ gauge, label, rows }: { gauge: Gauge; label: string; rows: number }) {
  const { ref: rootRef, size: rootSize } = useSize<HTMLDivElement>();
  const { ref: slotRef, size: slotSize } = useSize<HTMLDivElement>();
  const stage = useOnStage(rootRef);
  const beside = rows === 1 && (rootSize?.width ?? 0) >= BESIDE_WIDTH;
  const key = beside || rows >= 2;
  const geo = rootSize === null || slotSize === null ? null : gaugeGeometry(slotSize.width, rootSize.height - (key && !beside ? KEY_ROOM : 0), stage);
  const width = slotSize?.width ?? 0;
  return (
    <div
      ref={rootRef}
      className={`min-h-0 flex-1 ${beside ? 'grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] items-center gap-4' : 'flex flex-col justify-center'}`}
    >
      <div ref={slotRef} dir="ltr" role="img" aria-label={label} className="relative w-full flex-none" style={{ height: geo?.height ?? 0 }}>
        {geo !== null && (
          <>
            <svg width={width} height={geo.height} aria-hidden="true" className="absolute inset-0 overflow-visible">
              <DialShapes gauge={gauge} geo={geo} width={width} />
              <DialLabels gauge={gauge} geo={geo} width={width} />
            </svg>
            <Inside gauge={gauge} geo={geo} width={width} stage={stage} />
          </>
        )}
      </div>
      {key && <Key gauge={gauge} beside={beside} />}
    </div>
  );
}

/** A 180-degree arc filling clockwise from the minimum, with three bands around it (charts.md, "Gauge"). */
export function GaugeCard({ result, visual, title, rows }: GaugeCardProps) {
  const computed = computeGauge(result, visual);
  if (!computed.ok) {
    return <ChartProblemView problem={computed.problem} />;
  }
  return <Body gauge={computed.gauge} label={gaugeText(title, computed.gauge)} rows={rows} />;
}
