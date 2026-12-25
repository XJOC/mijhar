import { expect, test } from 'vitest';

import type { VisualConfig } from '../../api/types';
import { plotSettings } from './plotSettings';
import { clearAxes, keepSaved } from './previewInput';
import { configProblem, visualFor, visualOnType } from './typeConfig';

const split: VisualConfig = { x: 'day', y: ['total'], money: [], col_col: 'status', stack: 'stacked', goal: { value: '40' } };
const pair: VisualConfig = { x: 'day', y: ['a', 'b', 'c'], money: [], stack: 'percent', goal: { value: '40' } };

test('saving a split card keeps its split, its stack and its goal', () => {
  expect(visualFor('bar', split)).toEqual(split);
  expect(visualFor('area', split)).toEqual(split);
});

test('another type drops what it cannot take', () => {
  expect(visualOnType('line', split)).toEqual({ x: 'day', y: ['total'], money: [], col_col: 'status', goal: { value: '40' } });
  expect(plotSettings('hbar', split)).toEqual({});
  expect(plotSettings('pie', split)).toEqual({});
});

test('a split needs an axis, one value and a column of its own', () => {
  expect(plotSettings('line', { ...split, x: null })).toEqual({ goal: { value: '40' } });
  expect(plotSettings('bar', { ...split, y: ['total', 'cost'] })).toEqual({ stack: 'stacked', goal: { value: '40' } });
  expect(plotSettings('bar', { ...split, col_col: 'day' })).toEqual({ goal: { value: '40' } });
});

test('a combo stacks its columns, and one column alone does not stack', () => {
  expect(plotSettings('combo', { ...pair, lines: ['c'] })).toEqual({ stack: 'percent' });
  expect(plotSettings('combo', { ...pair, lines: ['b', 'c'] })).toEqual({ goal: { value: '40' } });
});

test('shares take no goal, and a goal that is no amount holds the save', () => {
  expect(plotSettings('bar', pair)).toEqual({ stack: 'percent' });
  for (const value of ['0', '-5', '1,000', 'x']) {
    expect(configProblem('bar', { ...split, goal: { value } })).toEqual({ kind: 'plot_goal' });
  }
  expect(configProblem('bar', split)).toBeNull();
  expect(configProblem('bar', { ...pair, goal: { value: '0' } })).toBeNull();
});

test('choosing a split saves the axes it stands on, and automatic axes let it go', () => {
  const shown: VisualConfig = { x: 'day', y: ['total'], money: [] };
  expect(keepSaved({ x: null, y: [], money: [] }, shown, { ...shown, col_col: 'status' })).toEqual({ ...shown, col_col: 'status' });
  expect(clearAxes(split)).toEqual({ x: null, y: [], money: [], goal: { value: '40' } });
});
