import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BuilderDef } from '../../api/builder';
import { AUTO_PREVIEW_DELAY_MS } from './autoPreview';
import { emptyDef, saveBreakdown, saveCondition, saveJoin, saveMeasure, withTable } from './defOps';
import { previewText } from './previewSql';
import { PreviewScheduler } from './previewScheduler';

/** A fake database: each request takes `ms`, and the test counts how many were open at once. */
function fakeDatabase(ms: number, outcome: () => boolean = () => true) {
  const log = { sent: [] as string[], open: 0, mostOpen: 0 };
  const send = async (sql: string): Promise<boolean> => {
    log.sent.push(sql);
    log.open += 1;
    log.mostOpen = Math.max(log.mostOpen, log.open);
    await new Promise((resolve) => setTimeout(resolve, ms));
    log.open -= 1;
    return outcome();
  };
  return { log, send };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function wait(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}

describe('the quiet period', () => {
  it('turns choices made within 400 ms of each other into one request, the last', async () => {
    const db = fakeDatabase(10);
    const scheduler = new PreviewScheduler(db.send);
    scheduler.schedule('A', 'p|A');
    await wait(200);
    scheduler.schedule('B', 'p|B');
    await wait(200);
    scheduler.schedule('C', 'p|C');
    await wait(AUTO_PREVIEW_DELAY_MS - 1);
    expect(db.log.sent).toEqual([]);
    await wait(11);
    expect(db.log.sent).toEqual(['C']);
  });
});

describe('a text already on the stage', () => {
  it('is not asked for twice, unless its answer was cleared since, also while it ran', async () => {
    const db = fakeDatabase(1000);
    const scheduler = new PreviewScheduler(db.send);
    const ask = async (text: string, ms: number) => {
      scheduler.schedule(text, `p|${text}`);
      await wait(AUTO_PREVIEW_DELAY_MS + ms);
    };
    await ask('A', 1000);
    await ask('A', 1000);
    expect(db.log.sent).toEqual(['A']);
    scheduler.forget();
    await ask('A', 1000);
    expect(db.log.sent).toEqual(['A', 'A']);
    await ask('B', 500);
    scheduler.forget();
    await wait(1000);
    await ask('B', 1000);
    expect(db.log.sent).toEqual(['A', 'A', 'B', 'B']);
  });
});

describe('one request at a time', () => {
  it('holds a change made during a run, then sends only the newest of those', async () => {
    const db = fakeDatabase(1000);
    const scheduler = new PreviewScheduler(db.send);
    scheduler.schedule('A', 'p|A');
    await wait(AUTO_PREVIEW_DELAY_MS);
    expect(scheduler.busy).toBe(true);
    scheduler.schedule('B', 'p|B');
    await wait(AUTO_PREVIEW_DELAY_MS + 50);
    scheduler.schedule('C', 'p|C');
    await wait(AUTO_PREVIEW_DELAY_MS + 50);
    // B and C waited: A is still running.
    expect(db.log.sent).toEqual(['A']);
    await wait(2000);
    expect(db.log.sent).toEqual(['A', 'C']);
    expect(db.log.mostOpen).toBe(1);
  });

  it('never has two open, whatever the pace of the changes', async () => {
    const db = fakeDatabase(300);
    const scheduler = new PreviewScheduler(db.send);
    for (let step = 0; step < 40; step += 1) {
      scheduler.schedule(`q${String(step)}`, `p|q${String(step)}`);
      await wait(37 * (step % 5) + 20);
      if (step % 7 === 0) {
        scheduler.runNow(`now${String(step)}`, `p|now${String(step)}`);
      }
    }
    await wait(5000);
    expect(db.log.mostOpen).toBe(1);
    expect(scheduler.busy).toBe(false);
  });
});

describe('the same text', () => {
  it('is not sent again after it succeeded, but is after a person asks or after a failure', async () => {
    let ok = true;
    const db = fakeDatabase(10, () => ok);
    const scheduler = new PreviewScheduler(db.send);
    scheduler.schedule('A', 'p|A');
    await wait(500);
    scheduler.schedule('A', 'p|A');
    await wait(500);
    expect(db.log.sent).toEqual(['A']);
    scheduler.runNow('A', 'p|A');
    await wait(50);
    expect(db.log.sent).toEqual(['A', 'A']);
    ok = false;
    scheduler.schedule('B', 'p|B');
    await wait(500);
    scheduler.schedule('A', 'p|A');
    await wait(500);
    // B failed, so the card shows an error and A, though it succeeded before, runs again.
    expect(db.log.sent).toEqual(['A', 'A', 'B', 'A']);
  });
});

describe('stopping', () => {
  it('sends nothing after the editor closed', async () => {
    const db = fakeDatabase(10);
    const scheduler = new PreviewScheduler(db.send);
    scheduler.schedule('A', 'p|A');
    scheduler.stop();
    await wait(1000);
    expect(db.log.sent).toEqual([]);
  });

  it('drops what waits when the question cannot run', async () => {
    const db = fakeDatabase(10);
    const scheduler = new PreviewScheduler(db.send);
    scheduler.schedule('A', 'p|A');
    scheduler.cancelWaiting();
    await wait(1000);
    expect(db.log.sent).toEqual([]);
  });
});

/** The six steps of the contract example, in the order a person builds it. */
function contractSteps(): BuilderDef[] {
  const steps: BuilderDef[] = [];
  let def = withTable(emptyDef(), 'orders');
  steps.push(def);
  def = saveJoin(def, null, { table: 'customers', kind: 'left', from: 'orders', column: 'customer_id', ref_column: 'id' });
  steps.push(def);
  def = saveCondition(def, null, { column: { table: 'orders', name: 'status' }, op: 'is', values: ['completed'] });
  steps.push(def);
  def = saveCondition(def, null, { column: { table: 'orders', name: 'created_at' }, op: 'last', unit: 'month', count: 12, current: true });
  steps.push(def);
  def = saveMeasure(def, null, { fn: 'sum', column: { table: 'orders', name: 'total' }, as: 'revenue' });
  steps.push(def);
  def = saveBreakdown(def, null, { column: { table: 'orders', name: 'created_at' }, bucket: 'month', as: 'month' });
  steps.push(def);
  return steps;
}

describe('building the contract example from scratch', () => {
  it('sends at most 6 requests when every confirmed change gets its own, and never two at once', async () => {
    const db = fakeDatabase(250);
    const scheduler = new PreviewScheduler(db.send);
    for (const def of contractSteps()) {
      const text = previewText(def).sql;
      scheduler.schedule(text, `1|${text}`);
      // A person takes more than the quiet period for each choice, and the run is still going for some.
      await wait(AUTO_PREVIEW_DELAY_MS + 100);
    }
    await wait(2000);
    expect(db.log.sent.length).toBeLessThanOrEqual(6);
    expect(db.log.sent).toHaveLength(6);
    expect(db.log.mostOpen).toBe(1);
    // The raw-row steps are capped, the summary steps are not.
    expect(db.log.sent[0]).toContain('LIMIT 100');
    expect(db.log.sent[5]).not.toContain('LIMIT');
  });

  it('sends fewer when the choices come in quick succession, ending on the finished question', async () => {
    const db = fakeDatabase(250);
    const scheduler = new PreviewScheduler(db.send);
    const steps = contractSteps();
    for (const def of steps) {
      const text = previewText(def).sql;
      scheduler.schedule(text, `1|${text}`);
      await wait(120);
    }
    await wait(2000);
    expect(db.log.sent).toHaveLength(1);
    expect(db.log.sent[0]).toBe(previewText(steps[5] ?? emptyDef()).sql);
  });
});
