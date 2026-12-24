import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { PeriodConfig } from '../../api/types';
import { filesOf } from '../results/resultFile';
import { useCardRuns } from './useCardRuns';
import type { Preview } from './usePreview';
import type { WidgetForm } from './widgetInput';

const period: PeriodConfig = {
  from: 'start', to: 'end', time_zone: 'UTC', comparison: 'previous', coverage_start: '2024-01-01', coverage_end: '2024-02-29',
};
const plain: WidgetForm = {
  title: 'Cost', chart_type: 'kpi', sql_query: 'SELECT 1', visual_config: { x: null, y: [], money: [] },
  rows_sql: '', width: 6, height: 1, project_id: 3, builder: null,
};
const compared: WidgetForm = { ...plain, visual_config: { x: 'day', y: ['cost'], money: [], kpi_mode: 'series', period } };
const dates = ['start', 'end'].map((name) => ({
  name, label: name, kind: 'date' as const, multiple: false, allowed_values: [],
}));

/** The files the editor would offer beside a preview that ran `ranSql`. */
function offered(form: WidgetForm, ranSql: string, blocked = false) {
  const result = { columns: ['day', 'cost'], rows: [], truncated: false };
  const preview = {
    result, files: filesOf('/projects/3/preview-sql', { sql: 'SELECT 1', filters: [], values: {} }), lastGood: null, pending: false, error: null, ranSql,
  } as unknown as Preview & { analysis: undefined };
  let files: Preview['files'] = null;
  function Probe() {
    files = useCardRuns({
      runPath: '/widgets/9/run', saved: form, form, access: 'uses', builder: { active: false } as never,
      preview, filters: dates, values: { start: ['2024-02-01'], end: ['2024-02-29'] }, blocked,
    }).preview.files;
    return null;
  }
  renderToStaticMarkup(<Probe />);
  return files;
}

test('a hidden preview leaves no file of an earlier result to ask for', () => {
  expect(offered(plain, 'SELECT 1')).not.toBeNull();
  expect(offered(plain, 'SELECT 1', true)).toBeNull();
  // A period shows only what its saved placement ran, never what a draft query returned.
  expect(offered(compared, 'SELECT 1')).toBeNull();
});
