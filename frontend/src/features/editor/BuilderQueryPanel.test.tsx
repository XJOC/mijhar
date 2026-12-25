import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { ApiError } from '../../api/client';
import { t } from '../../i18n';
import { generateSql } from '../builder/generate';
import { contractDef } from '../builder/testDefs';
import { SqlNotes, SqlToggle } from './BuilderQueryPanel';
import { HistoryButtons } from './HistoryButtons';
import { waitingReason } from './previewParts';
import type { BuilderCard } from './useBuilderCard';
import type { Preview } from './usePreview';

const idle: Preview = {
  run: () => undefined,
  runAsync: () => Promise.resolve(true),
  runSaved: () => undefined,
  reset: () => undefined,
  pending: false,
  error: null,
  result: null,
  files: null,
  lastGood: null,
  ranSql: null,
};

/** The parts of a builder card the SQL panel reads; the rest is not drawn here. */
function card(change: Partial<BuilderCard> = {}): BuilderCard {
  const def = contractDef();
  return {
    active: true,
    def,
    lines: generateSql(def).lines,
    fresh: [],
    missing: [],
    verdict: { auto: true },
    runnable: true,
    broken: false,
    capped: false,
    warning: false,
    schema: { isPending: false },
    askDetach: () => undefined,
    stay: () => undefined,
    detach: () => undefined,
    startSql: () => undefined,
    ...change,
  } as unknown as BuilderCard;
}

function render(builder: BuilderCard, preview: Preview = idle): string {
  return renderToStaticMarkup(
    <>
      <HistoryButtons builder={builder} />
      <SqlToggle builder={builder} open={false} id="sql" onToggle={() => undefined} />
      <SqlNotes builder={builder} error={preview.error} onRun={() => undefined} open={false} id="sql" />
    </>,
  );
}

test('the block is titled as written by the builder, read only, with its edit button', () => {
  const html = render(card());
  expect(html).toContain(t('builder.sql_generated'));
  expect(html).toContain(t('builder.sql_by_builder'));
  expect(html).toContain(t('builder.edit_sql'));
  expect(html).toContain(t('builder.hover_hint'));
  expect(html).not.toContain(t('builder.detach_warning'));
});

test('editing the text opens the warning band with its two buttons, not a modal', () => {
  const html = render(card({ warning: true }));
  expect(html).toContain(t('builder.detach_warning'));
  expect(html).toContain(t('builder.detach_stay'));
  expect(html).toContain(t('builder.detach_go'));
  expect(html).not.toContain('aria-modal');
});

test('a database error is one Arabic sentence with its own next step, and no machine code', () => {
  const html = render(card(), { ...idle, error: new ApiError(504, 'query_timeout'), ranSql: 'x' });
  expect(html).toContain(t('errors.query_timeout'));
  // Advice on periods and joins fits a slow question alone, and that error already gives it.
  expect(html).not.toContain(t('builder.error_next'));
  expect(html).toContain(t('builder.retry'));
  expect(html).not.toContain('query_timeout');
});

test('a big table says why the preview waits, and a view says its own reason', () => {
  expect(waitingReason(card({ verdict: { auto: false, reason: 'large' } }))).toBe('builder.wait_large');
  expect(waitingReason(card({ verdict: { auto: false, reason: 'view' } }))).toBe('builder.wait_view');
  expect(waitingReason(card())).toBeNull();
  // A table that is gone is told of where it stood, and SQL waits for its own run.
  expect(waitingReason(card({ verdict: { auto: false, reason: 'missing' } }))).toBeNull();
  expect(waitingReason(card({ active: false, verdict: { auto: false, reason: 'large' } }))).toBeNull();
});

test('undo is offered once there is something to undo, and both stay when their history runs out', () => {
  const turn = () => undefined;
  const history = (change: Partial<BuilderCard>) => renderToStaticMarkup(<HistoryButtons builder={card(change)} />);
  expect(history({})).toBe('');
  expect(history({ undo: turn })).toContain(t('builder.preview_undo'));
  expect(history({ undo: turn })).not.toContain(t('builder.preview_redo'));
  const undone = history({ redo: turn });
  expect(undone).toContain(t('builder.preview_redo'));
  expect(undone.match(/aria-disabled="true"/g)).toHaveLength(1);
});

test('generated SQL starts collapsed, and detaching always exposes the warning', () => {
  expect(render(card())).toMatch(/aria-expanded="false" aria-controls=/);
  expect(render(card({ warning: true }))).toMatch(/aria-expanded="true" aria-controls=/);
});

test('a visual-only grant leaves the builder usable without any SQL controls', () => {
  const ready = render(card({ limited: true, undo: () => undefined }));
  expect(ready).not.toContain(t('builder.view_sql'));
  expect(ready).not.toContain(t('builder.edit_sql'));
  expect(ready).toContain(t('builder.preview_undo'));
});
