import { apiSend } from '../../../api/client';
import type { Arrangement } from '../../../api/types';
import { language } from '../../../i18n';

import type { readLayouts } from './file';

const PATH = '/admin/metabase-layouts';

export interface Plan {
  id: number;
  fingerprint: string;
  tabs: Arrangement[];
}

export interface Label {
  id: number;
  name: string;
  col: number | null;
  row: number | null;
  width: number;
  height: number;
}

interface Omitted {
  tab_id: number | null;
  name: string | null;
}

export interface Review {
  id: number;
  title: string;
  status: 'ready' | 'unchanged' | 'missing' | 'ambiguous' | 'tabs' | 'cards' | 'collision' | 'unsupported' | 'unavailable' | 'empty';
  coverage: { matched: number; source_only: Omitted[]; local_only: Omitted[] };
  plan: Plan | null;
  labels: Label[];
  tab_names: [number, string][];
}

type Preview = { items: Review[] } | { error: 'input' | 'link' | 'access' | 'connection' | 'limit' };

export function preview(url: string, key: string, dashboardId: number | null) {
  return apiSend<Preview>('POST', PATH + '/preview', { url, api_key: key, dashboard_id: dashboardId });
}

export function apply(boards: Plan[]) {
  return apiSend<never>('PUT', PATH, { boards });
}

export function selection(items: readonly Review[], excluded: ReadonlySet<number>): Plan[] {
  return items.flatMap(({ id, status, plan }) => status === 'ready' && plan !== null && !excluded.has(id) ? [plan] : []);
}

export const number = new Intl.NumberFormat(language.code).format;

export function previewFile(dashboards: Awaited<ReturnType<typeof readLayouts>>, dashboardId: number | null) {
  return apiSend<Preview>('POST', PATH + '/file', { dashboard_id: dashboardId, dashboards });
}
