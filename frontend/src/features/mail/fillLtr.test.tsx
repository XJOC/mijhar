import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { fillLtr } from './fillLtr';

test('each value is isolated left to right, so the sign of an offset stays in front', () => {
  const html = renderToStaticMarkup(<p>{fillLtr('من {from}، بتوقيت الخادم ({offset}).', { from: 'a@x.example', offset: '+03:00' })}</p>);
  expect(html).toBe('<p>من <bdi dir="ltr" class="whitespace-nowrap">a@x.example</bdi>، بتوقيت الخادم (<bdi dir="ltr" class="whitespace-nowrap">+03:00</bdi>).</p>');
});
