import { AUTO_PREVIEW_DELAY_MS, shouldSendPreview } from './autoPreview';

interface Waiting<R> {
  request: R;
  /** Names what the request would show: the project and the text, so the same text is not asked twice. */
  key: string;
  /** A person pressed "تشغيل": it is sent even when the text matches the last preview. */
  forced: boolean;
}

/**
 * Decides when a preview request goes out (PROJECT_PLAN section 8, "المعاينة في المنشئ"). Every request is
 * a query on the project's database, and cancelling one in the browser does not stop it there, so:
 * a confirmed change waits `delayMs` for the next one; only one request is in flight at any moment; a
 * change that arrives meanwhile waits for it and then only the newest is sent; and a text equal to the
 * last successful preview is not sent again unless a person asked for it.
 */
export class PreviewScheduler<R> {
  private inFlight = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private waiting: Waiting<R> | null = null;
  private lastGood: string | null = null;
  /** What is in flight was cleared before it came. */
  private cleared = false;
  private stopped = false;

  constructor(
    /** Resolves true when the preview succeeded, false when it failed. It must not reject. */
    private readonly send: (request: R) => Promise<boolean>,
    private readonly delayMs: number = AUTO_PREVIEW_DELAY_MS,
  ) {}

  /** A confirmed change: the newest one wins, and it is sent after the quiet period. */
  schedule(request: R, key: string): void {
    this.waiting = { request, key, forced: false };
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, this.delayMs);
  }

  /** "تشغيل": no quiet period, and the text may match the last preview. */
  runNow(request: R, key: string): void {
    this.clearTimer();
    this.waiting = { request, key, forced: true };
    this.flush();
  }

  /** Whatever is waiting is dropped, such as when the question cannot run. A request in flight finishes. */
  cancelWaiting(): void {
    this.clearTimer();
    this.waiting = null;
  }

  /** The answer was taken off the stage, so the text it was of has to run again when it comes back. */
  forget(): void {
    this.cancelWaiting();
    this.lastGood = null;
    this.cleared = this.inFlight;
  }

  /** The editor is open (again): React runs an effect's setup, cleanup and setup once in development. */
  start(): void {
    this.stopped = false;
  }

  /** The editor closed: nothing is sent after this. */
  stop(): void {
    this.stopped = true;
    this.cancelWaiting();
  }

  get busy(): boolean {
    return this.inFlight;
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private flush(): void {
    const next = this.waiting;
    if (this.stopped || this.inFlight || next === null) {
      return;
    }
    this.waiting = null;
    if (!next.forced && !shouldSendPreview(next.key, this.lastGood)) {
      return;
    }
    this.inFlight = true;
    void this.send(next.request).then((ok) => {
      this.inFlight = false;
      // A failure forgets the key: the card shows the error, so the same text must be able to run again.
      this.lastGood = ok && !this.cleared ? next.key : null;
      this.cleared = false;
      // A change that came during the run and whose quiet period is over goes now; one still inside it
      // is sent by its own timer.
      if (this.timer === null) {
        this.flush();
      }
    });
  }
}
