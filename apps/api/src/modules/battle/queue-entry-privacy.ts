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

/**
 * The log has copies of the seeds and of the bag each actor started with (two rows side by side tell what was spent), so
 * every level of it is a list too. What the arena, the timers, the bars and the sounds read is here, and nothing else.
 */
const LOG_FIELDS = ['events', 'v2Events', 'outcome', 'durationTicks', 'searchStartAt'];
const HEADER_FIELDS = ['characterSnapshot', 'monsterSnapshot', 'raidMonsterId', 'raidSnapshot', 'tickDurationMs'];
const INPUT_FIELDS = ['definitions', 'tickDurationMs'];
const ACTOR_FIELDS = ['id', 'name', 'kind', 'team', 'position', 'snapshot', 'definitionId', 'principalActorId', 'encounterRole'];

const pick = (source: any, fields: readonly string[]): any => Object.fromEntries(fields.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));

function publicLog(log: any): any {
  if (!log) return log;
  const entry = pick(log, LOG_FIELDS);
  if (!log.header) return entry;
  const { v2Input } = log.header;
  const header = pick(log.header, HEADER_FIELDS);
  if (v2Input) header.v2Input = { ...pick(v2Input, INPUT_FIELDS), actors: v2Input.actors?.map((actor: any) => pick(actor, ACTOR_FIELDS)) };
  return { ...entry, header };
}

/** Never mutates the row. */
export function publicQueueEntry(row: BattleQueueEntry): PublicQueueEntry {
  if (row.resolved) return row;
  const entry = Object.fromEntries(PUBLIC_FIELDS.filter((key) => key in row).map((key) => [key, row[key]])) as unknown as PublicQueueEntry;
  return { ...entry, log: publicLog(row.log) };
}
