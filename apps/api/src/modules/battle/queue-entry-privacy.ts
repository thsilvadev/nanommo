import type { BattleQueueEntry } from '../../database/entities';

/**
 * A queued battle is simulated and paid out on paper long before it is fought. What it will pay, what it will spend and
 * the seed it is drawn from stay on the server until it ends: every queue row that leaves for a client passes through here.
 * The fields are listed one by one, so a new column stays private until someone adds it. Finished battles go out whole.
 */
const PUBLIC_FIELDS = [
  'id', 'characterId', 'sequenceIndex', 'tickDurationMs', 'mapId', 'monsterId', 'startAt', 'endAt',
  'cancelledAt', 'cancellationReason', 'outcome', 'log', 'hpAfter', 'spAfter', 'resolved',
] as const satisfies ReadonlyArray<keyof BattleQueueEntry>;

export type PublicQueueEntry = Pick<BattleQueueEntry, (typeof PUBLIC_FIELDS)[number]>;

/** The log keeps its own copies of the seed, and the bag each actor started with (two rows side by side tell what was spent). */
function publicLog(log: any): any {
  if (!log?.header) return log;
  const { seedUsed: _seedUsed, v2Input, ...header } = log.header;
  if (!v2Input) return { ...log, header };
  const { seed: _seed, ...input } = v2Input;
  const actors = input.actors?.map(({ inventory: _inventory, ...actor }: any) => actor);
  return { ...log, header: { ...header, v2Input: { ...input, actors } } };
}

/** Never mutates the row. */
export function publicQueueEntry(row: BattleQueueEntry): PublicQueueEntry {
  if (row.resolved) return row;
  const entry = Object.fromEntries(PUBLIC_FIELDS.filter((key) => key in row).map((key) => [key, row[key]])) as unknown as PublicQueueEntry;
  return { ...entry, log: publicLog(row.log) };
}
