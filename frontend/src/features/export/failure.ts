/** A job that stopped for a reason the viewer can read, such as a card they may not open. */
export class ExportFailure extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super(reason);
    this.name = 'ExportFailure';
    this.reason = reason;
  }
}
