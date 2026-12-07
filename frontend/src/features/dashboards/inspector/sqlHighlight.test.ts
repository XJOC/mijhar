import { expect, test } from 'vitest';

import { highlightSql } from './sqlHighlight';

const kinds = (sql: string) => highlightSql(sql).map((line) => line.map((token) => `${token.kind}:${token.text}`));

test('keywords, functions, parameters and optional blocks take their kinds', () => {
  expect(kinds('SELECT SUM(total) AS t FROM orders [[WHERE city = {{city}}]]')).toEqual([
    [
      'keyword:SELECT',
      'text: ',
      'function:SUM',
      'text:(total) ',
      'keyword:AS',
      'text: t ',
      'keyword:FROM',
      'text: orders ',
      'optional:[[',
      'keyword:WHERE',
      'text: city = ',
      'param:{{city}}',
      'optional:]]',
    ],
  ]);
});

test('words inside strings and comments are not coloured', () => {
  expect(kinds("SELECT 'from where' -- group by")).toEqual([
    ['keyword:SELECT', "text: 'from where' ", 'comment:-- group by'],
  ]);
});

test('lines are kept, and a block comment is split at each line end', () => {
  expect(kinds('/* a\nb */\nselect')).toEqual([['comment:/* a'], ['comment:b */'], ['keyword:select']]);
  expect(highlightSql('a\n\nb')).toHaveLength(3);
});
