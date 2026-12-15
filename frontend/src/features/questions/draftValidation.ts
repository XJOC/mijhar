import type { DashboardFilter, WorkspaceDatabase } from '../../api/types';
import type { MessageKey } from '../../i18n';
import { COLUMNS } from '../dashboards/units';
import { CHART_TYPES } from '../editor/chartTypes';
import type { DraftBody } from './draftApi';
import { draftSources, selectedDatabase, validDraftName, type DraftSelections, type DraftSource } from './draftSources';

export const MAX_DRAFT_BYTES = 256 * 1024;
const MAX_QUESTIONS = 24;
const MAX_FILTERS = 24;
const MAX_VALUES = 100;

type Fields = Record<string, unknown>;
type DraftError = { error: MessageKey };

interface DraftInput {
  value: Fields & { dashboard: Fields; questions: Fields[]; placements: Fields[] };
  version: 1 | 2;
  sources: DraftSource[];
}

function object(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function filled(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function integer(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

function tooLarge(raw: string): boolean {
  return raw.length > MAX_DRAFT_BYTES || new TextEncoder().encode(raw).length > MAX_DRAFT_BYTES;
}

// JSON.parse keeps the last duplicate. Check names in each object before reserializing for the server.
function ambiguous(raw: string): boolean {
  const keys: Set<string>[] = [];
  for (const match of raw.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[{}]/g)) {
    const token = match[0];
    if (token === '{') keys.push(new Set());
    else if (token === '}') keys.pop();
    else if (token.endsWith(':')) {
      const name: unknown = JSON.parse(token.slice(0, -1));
      const current = keys.at(-1);
      if (typeof name !== 'string' || current === undefined || current.has(name)) return true;
      current.add(name);
    }
  }
  return false;
}

function oneId(ids: unknown[]) {
  const set = new Set(ids.filter((id) => id !== null && id !== undefined));
  return set.size <= 1 && [...set].every((id) => integer(id, 1));
}

function hasDestinationId(item: Fields) {
  return 'folder_id' in item || 'project_id' in item || 'tab_id' in item;
}

function validFilter(value: unknown): value is DashboardFilter {
  return object(value) && filled(value.name) && filled(value.label)
    && (value.kind === 'text' || value.kind === 'number' || value.kind === 'date')
    && typeof value.multiple === 'boolean'
    && Array.isArray(value.allowed_values) && value.allowed_values.length <= MAX_VALUES
    && value.allowed_values.every((item) => typeof item === 'string')
    && (value.range_to === undefined || filled(value.range_to))
    && (value.values_query === undefined || value.values_query === null);
}

function sameFilter(a: DashboardFilter, b: DashboardFilter) {
  return a.name === b.name && a.label === b.label && a.kind === b.kind && a.multiple === b.multiple
    && a.range_to === b.range_to && a.allowed_values.length === b.allowed_values.length
    && a.allowed_values.every((value, i) => value === b.allowed_values[i]);
}

function validFilters(filters: unknown, board?: DashboardFilter[]): filters is DashboardFilter[] {
  if (!Array.isArray(filters) || filters.length > MAX_FILTERS || !filters.every(validFilter)) return false;
  const names = new Set(filters.map((filter) => filter.name));
  return names.size === filters.length && (board === undefined || filters.every((filter) => board.some((other) => sameFilter(other, filter))));
}

function validQuestions(questions: Fields[]): boolean {
  return questions.every((q) => filled(q.ref) && filled(q.title) && filled(q.sql_query)
    && CHART_TYPES.some((type) => type === q.chart_type) && object(q.visual_config)
    && (q.builder === undefined || q.builder === null) && (q.rows_sql === undefined || q.rows_sql === null));
}

function validPlacements(placements: unknown, board: string, questions: Fields[], version: 1 | 2): placements is Fields[] {
  if (!Array.isArray(placements) || placements.length !== questions.length) return false;
  const missing = new Set(questions.map((q) => q.ref));
  const positions = new Map<string | undefined, Set<number>>();
  for (const place of placements) {
    if (!object(place) || place.dashboard_ref !== board || !missing.delete(place.question_ref)
      || (version === 1 && place.tab_id !== null && place.tab_id !== undefined) || !integer(place.position, 0)
      || !integer(place.width, 1, COLUMNS) || !integer(place.height, 1, 3)) return false;
    const tab = place.tab;
    if (tab !== undefined && (version !== 2 || !validDraftName(tab))) return false;
    const used = positions.get(tab) ?? new Set<number>();
    if (used.has(place.position)) return false;
    used.add(place.position);
    positions.set(tab, used);
  }
  return positions.has(undefined) ? positions.size === 1 : positions.size >= 2;
}

// Keep extra fields for the server to reject. It checks the complete schema, chart settings, SQL and permissions.
function inspect(value: unknown): DraftInput | DraftError {
  if (!object(value) || (value.version !== 1 && value.version !== 2) || value.grid !== COLUMNS) return { error: 'draft.format' };
  const { version, dashboard, questions, placements } = value;
  if (!object(dashboard) || !filled(dashboard.ref) || !filled(dashboard.title) || typeof dashboard.description !== 'string'
    || !Array.isArray(questions) || questions.length < 1 || questions.length > MAX_QUESTIONS) return { error: 'draft.format' };
  if (!questions.every(object) || !validQuestions(questions)) return { error: 'draft.question' };
  const sources = draftSources(version, value.engine, questions);
  if (sources === null) return { error: version === 1 ? 'draft.engine' : 'draft.source_format' };
  const references = new Set([dashboard.ref, ...questions.map((q) => q.ref)]);
  if (references.size !== questions.length + 1) return { error: 'draft.reference' };
  if (version === 1 && (!oneId([dashboard.folder_id, ...questions.map((q) => q.folder_id)])
    || !oneId(questions.map((q) => q.project_id)))) return { error: 'draft.ids' };
  const filters = dashboard.filters;
  if (!validFilters(filters) || !questions.every((q) => validFilters(q.filters, filters))) return { error: 'draft.filter' };
  if (!validPlacements(placements, dashboard.ref, questions, version)) return { error: version === 1 ? 'draft.place' : 'draft.place_v2' };
  if (version === 2 && [value, dashboard, ...questions, ...placements].some(hasDestinationId)) return { error: 'draft.ids_v2' };
  return { version, sources, value: { ...value, dashboard, questions, placements } };
}

export function inspectDraft(raw: string): DraftInput | DraftError {
  if (tooLarge(raw)) return { error: 'draft.large' };
  try {
    const value: unknown = JSON.parse(raw);
    if (ambiguous(raw)) return { error: 'draft.json' };
    return inspect(value);
  } catch {
    return { error: 'draft.json' };
  }
}

export function parseDraft(raw: string, folderId: number, database: WorkspaceDatabase) {
  const input = inspectDraft(raw);
  return 'error' in input ? input : bindDraft(input, folderId, [database], new Map([[null, database.id]]));
}

export function bindDraft(input: DraftInput, folderId: number, databases: WorkspaceDatabase[], selected: DraftSelections): { draft: DraftBody } | DraftError {
  const projects = new Map<string | null, number>();
  for (const source of input.sources) {
    const database = selectedDatabase(source, databases, selected);
    if (database === undefined) return { error: input.version === 1 ? 'draft.engine' : 'draft.source_database' };
    projects.set(source.name, database.id);
  }
  const { value } = input;
  const draft = {
    ...value,
    dashboard: { ...value.dashboard, folder_id: folderId },
    questions: value.questions.map((q) => ({
      ...q, folder_id: folderId, project_id: projects.get(typeof q.source === 'string' ? q.source : null), builder: null, rows_sql: null,
    })),
    placements: value.placements.map((place) => ({ ...place, tab_id: null })),
  };
  if (tooLarge(JSON.stringify(draft))) return { error: 'draft.large' };
  return { draft: draft as DraftBody };
}
