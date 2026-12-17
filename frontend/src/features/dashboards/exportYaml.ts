import type { QueryClient } from '@tanstack/react-query';

import type { DashboardView, Me, Tab } from '../../api/types';
import { ME_QUERY_KEY } from '../auth/useMe';
import { fileAccess } from '../export/pdf/runCards';
import { exportFileName, saveBlob } from './exportCsv';

type Scalar = string | number | boolean | null;

// JSON double quotes protect YAML punctuation, implicit dates, booleans and line breaks.
// Escape the remaining YAML control and line separator characters across readers.
function scalar(value: Scalar): string {
  return JSON.stringify(value).replace(/[\u007f-\u009f\u2028\u2029\ufffe\uffff]/gu, (char) =>
    '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'),
  );
}

function list(key: string, entries: Record<string, Scalar>[]): string {
  if (entries.length === 0) {
    return '  ' + key + ': []';
  }
  const rows = entries.map((entry) => {
    const fields = Object.entries(entry).map(([name, value]) => name + ': ' + scalar(value));
    return '    - ' + fields.join('\n      ');
  });
  return '  ' + key + ':\n' + rows.join('\n');
}

function byPosition(a: Pick<Tab, 'id' | 'position'>, b: Pick<Tab, 'id' | 'position'>): number {
  return a.position - b.position || a.id - b.id;
}

// Keep an explicit list of scalars, even for tabs. The admin response also carries queries and filter values.
export function dashboardYaml(dashboard: DashboardView): string {
  const filters = dashboard.filters.map(({ name, label, kind, multiple, range_to }) => ({
    name, label, kind, multiple, range_to: range_to ?? null,
  }));
  const tabs = [...dashboard.tabs].sort(byPosition).map(({ id, name, position }) => ({ id, name, position }));
  const widgets = [...dashboard.widgets].sort(byPosition).map((card) => ({
    id: card.id,
    question_id: card.question?.open === true ? card.question.id : null,
    chart_type: card.chart_type,
    tab_id: card.tab_id,
    position: card.position,
    col: card.col,
    row: card.row,
    width: card.width,
    height: card.height,
  }));
  return [
    'version: 1',
    'dashboard:',
    '  id: ' + scalar(dashboard.id),
    '  title: ' + scalar(dashboard.title),
    list('filters', filters),
    list('tabs', tabs),
    list('widgets', widgets),
    '',
  ].join('\n');
}

export async function downloadDashboardYaml(dashboard: DashboardView, client: QueryClient): Promise<void> {
  const check = fileAccess(client, dashboard);
  if (client.getQueryData<Me>(ME_QUERY_KEY)?.role !== 'admin' || !(await check()).can_build) {
    throw new Error('YAML access denied');
  }
  const blob = new Blob([dashboardYaml(dashboard)], { type: 'application/yaml;charset=utf-8' });
  if (!(await check()).can_build) throw new Error('YAML access denied');
  saveBlob(blob, exportFileName(dashboard.title, 'dashboard-' + String(dashboard.id), 'yaml'));
}
