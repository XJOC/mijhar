import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { NameSelect } from './Options';
import { panelPosition } from './Panel';

test('the short desktop in the report leaves a gap for the tip and keeps the footer in view', () => {
  const anchor = { left: 450, right: 632, top: 54, bottom: 90 };
  const rtl = panelPosition(anchor, true, 1034, 585, 408);
  expect(rtl).toEqual({ start: 402, tip: 91, side: 'below', room: 475 });
  expect(panelPosition(anchor, false, 1034, 585, 408)).toEqual({ ...rtl, start: 450 });
});

test('an edge picker flips above and points back to the trigger even after clamping', () => {
  const anchor = { left: 20, right: 92, top: 470, bottom: 510 };
  const rtl = panelPosition(anchor, true, 800, 540, 408);
  expect(rtl).toEqual({ start: 380, tip: 364, side: 'above', room: 450 });
  expect(panelPosition({ ...anchor, left: 708, right: 780 }, false, 800, 540, 408)).toEqual(rtl);
});

test('near the foot of a wide page a picker opens beside its pill, over the answer and not over the steps above', () => {
  const pill = { left: 1068, right: 1396, top: 524, bottom: 568 };
  expect(panelPosition(pill, true, 1440, 900, 408)).toMatchObject({ side: 'after', start: 380 });
  expect(panelPosition({ ...pill, left: 44, right: 372 }, false, 1440, 900, 408)).toMatchObject({ side: 'after', start: 380 });
});

test('a very short landscape screen or an offscreen trigger uses the viewport fallback', () => {
  const middle = { left: 340, right: 560, top: 160, bottom: 200 };
  expect(panelPosition(middle, false, 900, 360, 408)).toBeNull();
  expect(panelPosition({ ...middle, top: -52, bottom: -12 }, true, 900, 540, 408)).toBeNull();
});

test('name fields preserve the native labelled picker, with a separate wrapping display value', () => {
  const name = 'consultation_answers';
  const html = renderToStaticMarkup(<NameSelect label="Table" names={[name]} value={name} onChange={() => undefined} />);
  const id = /<label for="([^"]+)"/.exec(html)?.[1];
  expect(id).toBeTruthy();
  expect(html).toContain(`<select id="${id ?? ''}"`);
  expect(html).toContain(`<bdi dir="ltr">${name}</bdi>`);
  expect(html).toContain(`<option selected="">${name}</option>`);
});

test('when the full editor consumes vertical space, a side placement keeps all suggestions visible', () => {
  const rtl = panelPosition({ left: 414, right: 617, top: 257, bottom: 293 }, true, 1034, 585, 384);
  expect(rtl).toEqual({ start: 628, tip: -17.5, side: 'after', room: 561 });
  expect(panelPosition({ left: 416, right: 647, top: 257, bottom: 293 }, false, 1034, 585, 384))
    .toEqual({ ...rtl, start: 24, side: 'before' });
  expect(panelPosition({ left: 417, right: 620, top: 257, bottom: 293 }, false, 1034, 585, 384)).toEqual(rtl);
});
