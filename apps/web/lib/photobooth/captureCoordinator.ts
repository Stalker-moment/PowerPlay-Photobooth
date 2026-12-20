/** One capture at a time; a cancelled session can never commit a late camera result. */
export class CaptureCoordinator {
  private generation = 0;
  private locked = false;
  private closing = false;
  private pending: Promise<void> = Promise.resolve();
  get version() { return this.generation; }
  get busy() { return this.locked; }
  get isClosing() { return this.closing; }
  run(work: (isCurrent: () => boolean) => Promise<void>): Promise<void> {
    if (this.locked || this.closing) return this.pending;
    const generation = this.generation;
    this.locked = true;
    this.pending = Promise.resolve().then(() => work(() => generation === this.generation)).finally(() => {
      if (generation === this.generation) this.locked = false;
    });
    return this.pending;
  }
  async close() { this.closing = true; await this.pending; }
  reset() { this.generation++; this.locked = false; this.closing = false; this.pending = Promise.resolve(); }
}
