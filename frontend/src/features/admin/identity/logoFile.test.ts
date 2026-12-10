import { expect, test } from 'vitest';

import { t } from '../../../i18n';
import { checkFile, problemText, svgSize } from './logoFile';

const attributes = (values: Record<string, string>) => (name: string) => values[name] ?? null;

test('a file is refused by its type, then by its size', () => {
  expect(checkFile({ type: 'image/gif', size: 10 })).toEqual({ kind: 'type' });
  expect(checkFile({ type: 'image/png', size: 512 * 1024 })).toBeNull();
  expect(checkFile({ type: 'image/webp', size: 1840 * 1024 })).toEqual({ kind: 'size', kilobytes: 1840 });
});

test('a refusal names its figure', () => {
  expect(problemText({ kind: 'size', kilobytes: 1840 })).toBe(t('identity.logo_size').replace('{size}', '1,840'));
  expect(problemText({ kind: 'height', height: 40 })).toContain('40');
});

test('an SVG is as large as its width and height say, else as its viewBox', () => {
  expect(svgSize(attributes({ width: '64px', height: '32', viewBox: '0 0 1 1' }))).toEqual({ width: 64, height: 32 });
  expect(svgSize(attributes({ width: '100%', height: '100%', viewBox: '0,0, 236 64' }))).toEqual({ width: 236, height: 64 });
  expect(svgSize(attributes({ width: '10em' }))).toBeNull();
  expect(svgSize(attributes({ viewBox: '0 0 0 64' }))).toBeNull();
});
