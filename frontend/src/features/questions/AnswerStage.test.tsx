import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { ChartType, Layout, VisualConfig } from '../../api/types';
import { AnswerStage } from './AnswerStage';

const visual: VisualConfig = { x: null, y: ['total'], money: [] };

function stage(type: ChartType, { drawn = true, form = type, shape = 'seamed' as Layout, config = visual } = {}): string {
  return renderToStaticMarkup(
    <AnswerStage label="Sales" answer={{ chart_type: type, visual_config: config }} form={form} drawn={drawn} shape={shape}>
      drawing
    </AnswerStage>,
  );
}

test("a number takes the brand's colour, and nothing else does", () => {
  expect(stage('kpi')).toContain('data-figure="true"');
  expect(stage('line')).not.toContain('data-figure="true"');
  // Its rows, and a message in place of the number, stand on the plain sheet.
  expect(stage('kpi', { form: 'table' })).not.toContain('data-figure="true"');
  expect(stage('kpi', { drawn: false })).not.toContain('data-figure="true"');
});

test('the stage carries the card shape the organization chose', () => {
  expect(stage('line')).toContain('data-shape="seamed"');
  expect(stage('line', { shape: 'spaced' })).toContain('data-shape="spaced"');
});

test("a table meets the stage's edges, and a drawing starts where its title does", () => {
  expect(stage('table')).not.toContain('px-(--cell-x)');
  expect(stage('line')).toContain('px-(--cell-x)');
});

test('what stands over a drawing leaves it mounted, in the frame that places it', () => {
  const html = renderToStaticMarkup(
    <AnswerStage label="Sales" answer={{ chart_type: 'kpi', visual_config: visual }} form="kpi" drawn shape="seamed" over="rows">
      drawing
    </AnswerStage>,
  );
  expect(html).toMatch(/>rows<\/div><div hidden="" class="[^"]*my-auto[^"]*">drawing<\/div>/);
});
