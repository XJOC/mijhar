import type { QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { formatFigure } from '../../dashboards/charts/figure';
import { formatCell, formatShare } from '../../dashboards/charts/format';
import { computeGauge } from '../../dashboards/charts/gauge';
import { problemMessage, type ChartProblem } from '../../dashboards/charts/problem';
import { computeProgress, type Progress } from '../../dashboards/charts/progress';
import { trackBar } from './barBodies';
import { bigFigure } from './figures';
import { FONT_MONO } from './fonts';
import { div, isolate, span, txt, type Html } from './html';
import type { PdfColors } from './palette';

/** The room a card body has, in pixels. */
export interface Box {
  width: number;
  height: number;
}

export interface Paint {
  colors: PdfColors;
}

const GOAL_FIGURE = 34;

/** A sentence in the card's body: a failure's cause or a setting the admin must fix. */
export function sentence(text: string, color: string, tail: Html | null = null): Html {
  return div(`display:flex;flex:1;align-items:center;font-size:13px;line-height:1.5;color:${color}`, [span('', txt(text)), tail]);
}

export function problemBody(problem: ChartProblem, paint: Paint): Html {
  if (problem.kind === 'empty') {
    return sentence(t('result.empty'), paint.colors.muted);
  }
  const tail = problem.kind === 'missing_column' ? span(`font-family:'${FONT_MONO}';font-size:12px;margin-inline-start:6px`, isolate(txt(problem.column))) : null;
  return sentence(t(problemMessage(problem)), paint.colors.ink2, tail);
}

function column(number: Html, under: Html): Html {
  return div('display:flex;flex-direction:column;gap:6px', [number, under]);
}

/** The accent up to the goal, and past it only the overshoot in the colour of its news, as the screen's track does. */
function progressTrack(progress: Progress, colors: PdfColors): Html {
  if (!progress.over) return trackBar(progress.fill, colors.accent, colors.grid, 10);
  const part = (share: number, color: string) => div(`width:${(share * 100).toFixed(2)}%;height:10px;background:${color}`);
  const past = part(1 - progress.goalAt, progress.tone === 'bad' ? colors.down : colors.up);
  return div('display:flex;width:100%;height:10px;border-radius:3px;gap:2px;overflow:hidden', [part(progress.fill, colors.accent), past]);
}

export function progressBody(result: QueryResult, visual: VisualConfig, paint: Paint): Html {
  const computed = computeProgress(result, visual);
  if (!computed.ok) {
    return problemBody(computed.problem, paint);
  }
  const { progress } = computed;
  const { colors } = paint;
  const detail = [
    txt(`${t('progress.of')} `),
    isolate(txt(formatFigure(progress.goalCell))),
    progress.ratio === null ? null : txt(' · '),
    progress.ratio === null ? null : isolate(txt(formatShare(progress.ratio))),
  ];
  return column(
    bigFigure(formatFigure(progress.value), progress.money && progress.valueNumber !== null, colors.ink, GOAL_FIGURE),
    div('display:flex;flex-direction:column;gap:8px', [
      progressTrack(progress, colors),
      span(`font-size:12px;color:${colors.muted}`, detail),
    ]),
  );
}

export function gaugeBody(result: QueryResult, visual: VisualConfig, paint: Paint): Html {
  const computed = computeGauge(result, visual);
  if (!computed.ok) {
    return problemBody(computed.problem, paint);
  }
  const { gauge } = computed;
  const { colors } = paint;
  const tones = { bad: colors.down, warn: colors.warn, good: colors.up };
  const band = gauge.band === null ? null : gauge.bands[gauge.band];
  const name = band === null ? null : span(`font-size:13px;font-weight:600;color:${tones[band.tone]}`, txt(t(band.name)));
  const scale = [isolate(txt(formatCell(gauge.min))), txt(' – '), isolate(txt(formatCell(gauge.max)))];
  return column(
    bigFigure(formatFigure(gauge.value), gauge.money && gauge.valueNumber !== null, colors.ink, GOAL_FIGURE),
    div('display:flex;flex-direction:column;gap:8px', [
      name,
      trackBar(gauge.fraction, band === null ? colors.accent : tones[band.tone], colors.grid, 10),
      span(`font-size:12px;color:${colors.muted}`, scale),
    ]),
  );
}
