import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { t } from '../i18n';
import { Field, Form } from './form';

function render(pending: boolean): string {
  return renderToStaticMarkup(
    <Form onSubmit={() => undefined} submitLabel="save" pending={pending} error={null}>
      <Field label="Email" error="form.required">
        {(props) => <input {...props} />}
      </Field>
    </Form>,
  );
}

test('while a save is out its button is dimmed and stays in the tab order, so the focus is not lost', () => {
  const button = /<button[^>]*>/.exec(render(true))?.[0] ?? '';
  expect(button).toContain('aria-disabled="true"');
  expect(button).not.toContain(' disabled=""');
  expect(render(true)).toContain(t('form.saving'));
  expect(render(false)).toContain('aria-disabled="false"');
});

test('a wrong field says so to a screen reader, with the reason under it', () => {
  const html = render(false);
  expect(html).toContain('aria-invalid="true"');
  const note = /aria-describedby="([^"]+)"/.exec(html)?.[1] ?? '';
  expect(html).toContain(`id="${note}"`);
  expect(html).toContain(t('form.required'));
});
