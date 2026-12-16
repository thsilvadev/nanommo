import { performance } from 'node:perf_hooks';

/** Request-local timings: never record SQL, parameters, identities or authentication data. */
export class TournamentDiagnostics {
  private readonly started: number;
  private queryCount = 0;
  private queryMs = 0;
  private slowestQueryMs = 0;
  private slowestQueryIndex = 0;
  private characterMs = 0;
  private transactionWaitMs = 0;

  constructor(private readonly id: string, private readonly write: (line: string) => void,
    private readonly clock: () => number = () => performance.now()) { this.started = this.clock(); }

  markCharacter(ms: number): void { this.characterMs = ms; }
  markTransactionWait(ms: number): void { this.transactionWaitMs = ms; }
  now(): number { return this.clock(); }

  trackQueries(manager: { query: (...args: any[]) => Promise<any> }): void {
    const query = manager.query.bind(manager);
    manager.query = async (...args: any[]) => {
      const index = ++this.queryCount;
      const start = this.clock();
      try { return await query(...args); }
      finally {
        const elapsed = this.clock() - start;
        this.queryMs += elapsed;
        if (elapsed > this.slowestQueryMs) { this.slowestQueryMs = elapsed; this.slowestQueryIndex = index; }
      }
    };
  }

  complete(outcome: 'ok' | 'error'): void {
    const total = this.clock() - this.started;
    this.write(`[tournament-view] id=${this.id} outcome=${outcome} totalMs=${Math.round(total)} characterMs=${Math.round(this.characterMs)} transactionWaitMs=${Math.round(this.transactionWaitMs)} queries=${this.queryCount} queryMs=${Math.round(this.queryMs)} slowestQueryIndex=${this.slowestQueryIndex} slowestQueryMs=${Math.round(this.slowestQueryMs)}`);
  }

  closed(finished: boolean): void {
    if (!finished) this.write(`[tournament-view] id=${this.id} outcome=aborted elapsedMs=${Math.round(this.clock() - this.started)}`);
  }
}
