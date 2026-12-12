import { fork } from 'node:child_process';
import { join } from 'node:path';
import type { BattleInputV2, BattleResultV2 } from '@nanommo/shared';

export function runTournamentBattle(input: BattleInputV2): Promise<BattleResultV2> {
  return new Promise((resolve, reject) => {
    const child = fork(join(__dirname, 'tournament-worker.js'), [], { execArgv: [] });
    const timer = setTimeout(() => child.kill(), 45_000);
    child.once('message', (message: { result?: BattleResultV2; error?: string }) => {
      if (message.result) resolve(message.result);
      else reject(new Error(message.error ?? 'Missing tournament result'));
    });
    child.once('error', reject);
    child.once('close', () => {
      clearTimeout(timer);
      reject(new Error('Tournament worker exited before returning a result'));
    });
    child.send(input, error => { if (error) { child.kill(); reject(error); } });
  });
}
