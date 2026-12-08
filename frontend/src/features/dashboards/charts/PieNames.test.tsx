import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { PieNames } from './PieNames';

const names = ['الرياض', 'جدة'];
const colors = ['#111111', '#222222'];
const shares = ['75.0%', '25.0%'];

test('each name carries its colour and its share, and a long name is cut but titled whole', () => {
  const html = renderToStaticMarkup(<PieNames names={names} colors={colors} shares={shares} place="side" dir="rtl" />);
  expect(html).toContain('75.0%');
  expect(html).toContain('25.0%');
  expect(html).toContain('title="الرياض"');
  expect(html).toContain('truncate');
  expect(html).toContain('background-color:#111111');
});

test('beside the ring the names come first, on the left of the plot, and drop under it on a phone', () => {
  const html = renderToStaticMarkup(<PieNames names={names} colors={colors} shares={shares} place="side" dir="rtl" />);
  expect(html).toContain('order-first');
  expect(html).toContain('max-phone:order-last');
});

test('a one-column card shows the names only on a phone', () => {
  const html = renderToStaticMarkup(<PieNames names={names} colors={colors} shares={shares} place="phone" dir="rtl" />);
  expect(html).toContain('hidden');
  expect(html).toContain('max-phone:flex');
});
