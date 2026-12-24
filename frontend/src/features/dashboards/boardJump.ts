import type { BoardLinkReply } from '../../api/boardLink';
import type { BoardLink, Dashboard, DashboardFilter, FilterValues, Widget } from '../../api/types';
import { boardLinkValues } from './boardLink';
import type { MarkTarget } from './drill';
import { boardPath } from './rowsLink';

/** Only the saved links returned on the signed-in board can activate a chart. */
export function linksFor(sourceId: number, widgets: readonly Pick<Widget, 'id' | 'visual_config'>[]) {
  const links = new Map<number, BoardLink>();
  for (const { id, visual_config: visual } of widgets) {
    const link = visual.board_link;
    if (!link || visual.click === 'off' || link.dashboard_id === sourceId) continue;
    if (!Number.isSafeInteger(link.dashboard_id) || link.dashboard_id <= 0 || Object.keys(link).length !== 4) continue;
    if (!link.column || link.column !== visual.x || !link.target || !Array.isArray(link.filters)) continue;
    links.set(id, link);
  }
  return links;
}

export type BoardPreview = {
  id: number;
  title: string;
  values: FilterValues;
  mapped: DashboardFilter[];
  defaults: { label: string; values: string[] }[];
};

export function boardPreview(
  link: BoardLink,
  mark: Pick<MarkTarget, 'column' | 'value'>,
  applied: FilterValues,
  source: readonly DashboardFilter[],
  destination: Pick<Dashboard, 'id' | 'title' | 'filters'>,
): BoardPreview | null {
  const { id, title, filters } = destination;
  if (id !== link.dashboard_id || !title.trim()) return null;
  const values = boardLinkValues(link, mark, applied, source, filters);
  if (!values) return null;
  const mapped: DashboardFilter[] = [];
  for (const name of Object.keys(values)) {
    const field = filters.find((filter) => filter.name === name);
    if (!field) return null;
    mapped.push(field);
  }
  const defaults = filters.filter(({ name }) => !Object.hasOwn(values, name))
    .map(({ label, default_values }) => ({ label, values: default_values ?? [] }));
  return { id, title, values, mapped, defaults };
}

/** A changed mapping needs a new preview. An omitted default must stay absent from the URL. */
export function boardJumpPath(preview: BoardPreview, reply: BoardLinkReply): string | null {
  if (reply?.dashboard_id !== preview.id || !Number.isSafeInteger(preview.id) || preview.id <= 0) return null;
  if (Object.keys(reply).length !== 2 || !reply.filters || Object.keys(reply.filters).length !== preview.mapped.length) return null;
  for (const { name } of preview.mapped) {
    const sent = reply.filters[name];
    const expected = preview.values[name];
    if (!Array.isArray(sent) || !expected || sent.length !== expected.length || sent.some((value, i) => value !== expected[i])) {
      return null;
    }
  }
  return boardPath(preview.id, preview.mapped, reply.filters);
}
