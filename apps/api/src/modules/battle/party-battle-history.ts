/** Party battles always run on the fixed 500 ms combat tick (see SharedBattleService.publicBattle). */
const PARTY_TICK_MS = 500;

/**
 * Battle Logs for party battles. A party battle lives in shared_battles (V2 log, many actors) with one
 * shared_battle_participants row per character; the solo history reads battle_queue_entries only.
 * These helpers present a party battle from one participant's side in the shape the solo log uses.
 */
export interface PartyBattleRow {
  id: string; mapId: string; state: string; startAt: Date | string; endAt: Date | string;
  snapshot: { actors?: Array<{ id: string; name?: string; kind: string; definitionId?: string; snapshot?: { hp?: number } }> };
  log: { outcome?: string; escapedActorIds?: string[]; durationTicks?: number; events?: Array<{ tick: number; actorId?: string; targetIds?: string[]; action: string; payload?: Record<string, unknown> }> };
  result?: { fledAt?: string } | null;
  participantResult?: { xp?: number; drops?: unknown[]; hp?: number; sp?: number } | null;
}
type Data = { getMonsterById(id: string): any; getMapById(id: string): any };

/** Display names as the engine gives them: repeated monsters are numbered ("Wolf 1", "Wolf 2"). */
function actorNames(actors: NonNullable<PartyBattleRow['snapshot']['actors']>): Map<string, string> {
  const key = (a: { id: string; name?: string; definitionId?: string }) => a.name ?? a.definitionId ?? a.id;
  const counts = new Map<string, number>();
  for (const a of actors) if (a.kind === 'monster') counts.set(key(a), (counts.get(key(a)) ?? 0) + 1);
  const seen = new Map<string, number>();
  const names = new Map<string, string>();
  for (const a of actors) {
    const k = key(a), index = (seen.get(k) ?? 0) + 1; seen.set(k, index);
    names.set(a.id, a.kind === 'monster' && (counts.get(k) ?? 0) > 1 ? `${k} ${index}` : k);
  }
  return names;
}

export function partyHistoryEntry(row: PartyBattleRow, characterId: string, data: Data) {
  const actors = row.snapshot?.actors ?? [];
  const monsters = actors.filter(a => a.kind === 'monster');
  const groups = new Map<string, { name: string; count: number; level: number }>();
  for (const m of monsters) {
    const id = String(m.definitionId ?? m.id), def = data.getMonsterById(id);
    const group = groups.get(id) ?? { name: String(def?.name ?? m.name ?? id), count: 0, level: Number(def?.level ?? 0) };
    group.count++; groups.set(id, group);
  }
  const fled = row.state === 'fled';
  const fledAt = fled && row.result?.fledAt ? new Date(row.result.fledAt) : null;
  const map = data.getMapById(row.mapId);
  return {
    id: row.id, party: true as const,
    outcome: !fled && row.log?.outcome === 'win' ? 'win' as const : 'loss' as const,
    cancellationReason: fled ? 'flee' : null,
    escaped: !fled && row.log?.outcome === 'win' && monsters.length > 0 && monsters.every(m => row.log?.escapedActorIds?.includes(m.id)),
    monsterId: String(monsters[0]?.definitionId ?? ''),
    monsterName: [...groups.values()].map(g => (g.count > 1 ? `${g.name} ×${g.count}` : g.name)).join(', '),
    monsterLevel: Math.max(0, ...[...groups.values()].map(g => g.level)),
    allies: actors.filter(a => a.kind === 'character' && a.id !== characterId).map(a => String(a.name ?? a.id)),
    mapId: row.mapId, mapName: map?.name ?? row.mapId,
    startAt: row.startAt, endAt: fledAt ?? row.endAt, tickDurationMs: PARTY_TICK_MS,
    xpGain: Number(row.participantResult?.xp ?? 0), goldGain: 0,
  };
}

const ACTION_ALIASES: Record<string, string> = { status_apply: 'status_applied', status_tick: 'status_damage' };

export function partyBattleDetail(row: PartyBattleRow, characterId: string, data: Data) {
  const actors = row.snapshot?.actors ?? [];
  const names = actorNames(actors);
  const kinds = new Map(actors.map(a => [a.id, a.kind]));
  // A servant is in the log only: it came in during the fight, or with its owner.
  const servants = new Map((row.log?.events ?? []).filter(e => e.action === 'servant_join').map(e => [String(e.actorId), String(names.get(String(e.targetIds?.[0])) ?? '')]));
  for (const e of row.log?.events ?? []) if (e.action === 'servant_join') names.set(String(e.actorId), String(e.payload?.['name'] ?? ''));
  const servantOwner = (key: string, id: string | undefined) => (servants.has(String(id)) ? { [key]: servants.get(String(id)) } : {});
  const side = (id: string | undefined) => (id === characterId ? 'character' : kinds.get(String(id)) === 'monster' ? 'monster' : 'ally');
  const events = (row.log?.events ?? []).map(event => {
    // Line ids are the viewer's own only; the payload spread below would flatten anyone's into the entry.
    const { gambitLineId, ...payload } = event.payload ?? {};
    const targetId = event.targetIds?.[0] ?? event.actorId;
    return {
      ...payload, ...(gambitLineId !== undefined && event.actorId === characterId ? { gambitLineId } : {}), tick: event.tick, action: ACTION_ALIASES[event.action] ?? event.action,
      ...(payload['statusId'] !== undefined ? { status: payload['statusId'] } : {}),
      actor: side(event.actorId), target: side(targetId),
      actorName: names.get(String(event.actorId)) ?? 'Unknown', targetName: names.get(String(targetId)) ?? 'Unknown',
      ...servantOwner('actorServantOf', event.actorId), ...servantOwner('targetServantOf', targetId),
    };
  });
  const self = actors.find(a => a.id === characterId);
  return {
    ...partyHistoryEntry(row, characterId, data),
    drops: row.participantResult?.drops ?? [], itemsConsumed: [],
    hpAfter: Number(row.participantResult?.hp ?? 0), spAfter: Number(row.participantResult?.sp ?? 0), seedUsed: '',
    log: {
      version: 2, durationTicks: Number(row.log?.durationTicks ?? 0), events,
      header: {
        characterSnapshot: { hp: self?.snapshot?.hp ?? null, characterName: self?.name ?? null },
        monsterSnapshot: { hp: actors.filter(a => a.kind === 'monster').reduce((sum, a) => sum + Number(a.snapshot?.hp ?? 0), 0) },
      },
    },
  };
}
