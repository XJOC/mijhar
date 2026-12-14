import { expect, test } from 'vitest';

import { readLayouts } from './file';

const board = {
  id: 1, name: 'Sales', description: 'private',
  tabs: [{ id: 9, name: 'Overview', extra: 'private' }],
  ordered_cards: [
    { card_id: 3, dashboard_tab_id: 9, row: 0, col: 0, sizeX: 8, sizeY: 4,
      card: { name: 'Count', display: 'scalar', dataset_query: { native: { query: 'private' } } },
      visualization_settings: { text: 'private' } },
    { dashboard_tab_id: 9, row: 4, col: 0, size_x: 24, size_y: 1,
      visualization_settings: { text: 'Total', virtual_card: { display: 'heading', extra: 'private' } } },
  ],
};

function file(value: unknown) {
  const data = JSON.stringify(value);
  return { size: data.length, text: () => Promise.resolve(data) };
}

test('only names, layout and card types reach the preview', async () => {
  const result = await readLayouts([file({ dashboards: [board] })]);
  expect(JSON.stringify(result)).not.toContain('private');
  expect(result[0]?.dashcards[0]).toMatchObject({ size_x: 8, size_y: 4, card: { name: 'Count', display: 'scalar' } });
  expect(result[0]?.dashcards[1]).toMatchObject({ visualization_settings: { text: 'Total' } });
});

test('one bundle and several selected dashboard files produce the same review', async () => {
  const second = { ...board, id: 2 };
  expect(await readLayouts([file(board), file(second)])).toEqual(await readLayouts([file([board, second])]));
});

test('a malformed file stops the entire selection and a large file is rejected before reading', async () => {
  await expect(readLayouts([file(board), file({ name: 'Unknown' })])).rejects.toThrow();
  await expect(readLayouts([file([])])).rejects.toThrow();
  await expect(readLayouts([{ ...file(board), size: 9 * 1024 * 1024 }])).rejects.toThrow(RangeError);
});
