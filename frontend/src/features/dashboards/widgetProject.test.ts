import { expect, test } from 'vitest';

import { otherProjectName } from './widgetProject';

const projects = [
  { id: 1, name: 'Shop' },
  { id: 2, name: 'Analytics' },
];

test("names the card's project when it is not the dashboard's", () => {
  expect(otherProjectName(2, 1, projects)).toBe('Analytics');
});

test("names nothing for a card on the dashboard's own project", () => {
  expect(otherProjectName(1, 1, projects)).toBeNull();
});

test('names nothing while the dashboard or the project is unknown', () => {
  expect(otherProjectName(2, null, projects)).toBeNull();
  expect(otherProjectName(3, 1, projects)).toBeNull();
});
