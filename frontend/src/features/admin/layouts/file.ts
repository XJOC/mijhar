// Only the layout projection may leave the browser. A Metabase export can
// contain queries, database identifiers, filter values and sharing settings.
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_BOARDS = 2000;
const MAX_CARDS = 20_000;

function object(input: unknown): Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new Error('shape');
  return input as Record<string, unknown>;
}

function integer(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new Error('integer');
  return value;
}

function string(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error('string');
  return value;
}

function tab(input: unknown) {
  const entry = object(input);
  return { id: integer(entry.id), name: string(entry.name) };
}

function card(input: unknown) {
  const c = object(input);
  const place = {
    dashboard_tab_id: c.dashboard_tab_id == null ? null : integer(c.dashboard_tab_id),
    col: integer(c.col), row: integer(c.row),
    size_x: integer(c.size_x ?? c.sizeX), size_y: integer(c.size_y ?? c.sizeY),
  };
  if (c.card_id != null) {
    const question = object(c.card);
    const display = typeof question.display === 'string' ? question.display : null;
    return { ...place, card_id: integer(c.card_id), card: { name: string(question.name), display } };
  }
  const settings = object(c.visualization_settings ?? {});
  const kind = object(settings.virtual_card ?? {}).display;
  if (kind !== 'heading' && kind !== 'text') return place;
  return { ...place, visualization_settings: { text: string(settings.text), virtual_card: { display: kind } } };
}

function board(input: unknown) {
  const entry = object(input);
  const cards = entry.dashcards ?? entry.ordered_cards;
  const tabs: unknown = entry.tabs ?? [];
  if (entry.archived || !Array.isArray(cards) || !Array.isArray(tabs)) throw new Error('board');
  if (cards.length + tabs.length > MAX_CARDS) throw new RangeError();
  return { ...tab(entry), tabs: tabs.map(tab), dashcards: cards.map(card) };
}

export async function readLayouts(files: readonly Pick<File, 'size' | 'text'>[]) {
  if (!files.length) throw new Error('empty');
  if (files.length > MAX_BOARDS || files.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES) throw new RangeError();
  const dashboards: ReturnType<typeof board>[] = [];
  let count = 0;
  for (const file of files) {
    const input: unknown = JSON.parse(await file.text());
    const values: unknown = Array.isArray(input) ? input : (object(input).dashboards ?? [input]);
    if (!Array.isArray(values) || !values.length) throw new Error('boards');
    if (dashboards.length + values.length > MAX_BOARDS) throw new RangeError();
    for (const value of values) {
      const next = board(value);
      count += next.tabs.length + next.dashcards.length;
      if (count > MAX_CARDS) throw new RangeError();
      dashboards.push(next);
    }
  }
  return dashboards;
}
