import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { Marks } from '../drillContext';
import { PieNames } from './PieNames';

const inert: Marks = {
  active: false,
  target: () => null,
  lit: () => false,
  dimming: false,
  litIndex: null,
  start: 0,
  tabIndex: () => -1,
  focused: () => undefined,
  hint: () => null,
  menu: () => false,
  label: (_index, name) => name,
  pick: () => undefined,
};

const names = ['الرياض', 'جدة'];
const colors = ['#111111', '#222222'];
const shares = ['75.0%', '25.0%'];

test('each name carries its colour and its share, and a long name is cut but titled whole', () => {
  const html = renderToStaticMarkup(<PieNames names={names} colors={colors} shares={shares} place="side" dir="rtl" marks={inert} figures={[]} />);
  expect(html).toContain('75.0%');
  expect(html).toContain('25.0%');
  expect(html).toContain('title="الرياض"');
  expect(html).toContain('truncate');
  expect(html).toContain('background-color:#111111');
});

test('beside the ring the names come first, on the left of the plot, and drop under it on a phone', () => {
  const html = renderToStaticMarkup(<PieNames names={names} colors={colors} shares={shares} place="side" dir="rtl" marks={inert} figures={[]} />);
  expect(html).toContain('order-first');
  expect(html).toContain('max-phone:order-last');
});

test('a one-column card shows the names only on a phone', () => {
  const html = renderToStaticMarkup(<PieNames names={names} colors={colors} shares={shares} place="phone" dir="rtl" marks={inert} figures={[]} />);
  expect(html).toContain('hidden');
  expect(html).toContain('max-phone:flex');
});

test('an inspected row presents its figure and percentage without adding a filter action for Other', () => {
  const html = renderToStaticMarkup(
    <PieNames names={['Riyadh', 'Other']} colors={colors} shares={shares} figures={['3,000', '1,000']} other current={1} place="side" dir="ltr" marks={inert} />,
  );
  expect(html).toContain('3,000');
  expect(html).toContain('1,000');
  expect(html).toContain('25.0%');
  expect(html).toContain('data-inspected="true"');
  expect(html).toContain('phone:sticky');
  expect(html).not.toContain('<button');
});

test('long amounts leave room for the category and share', () => {
  const html = renderToStaticMarkup(
    <PieNames names={names} colors={colors} shares={shares} figures={['33,333,333,333.20', '1,000']} place="side" dir="rtl" marks={inert} />,
  );
  expect(html).toContain('الرياض');
  expect(html).toContain('75.0%');
  expect(html).not.toContain('33,333,333,333.20');
});
