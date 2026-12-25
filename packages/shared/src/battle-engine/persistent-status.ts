/**
 * Character.statusEffects outlives an individual combat only when a successful
 * FLEE commits its checkpoint. Persist those carried effects against wall-clock
 * time; expiresAtTick is meaningful only inside one immutable battle snapshot.
 */
import { DEFAULT_BATTLE_TICK_DURATION_MS } from './time';
import { SERVANT_STATUS } from './servant';

function readExpiryMs(value: unknown): number {
  if (typeof value === 'number') return value;
  return Date.parse(String(value ?? ''));
}

export function normalizePersistentStatusEffects(
  source: unknown,
  atMs: number,
): { statusEffects: any[]; changed: boolean } {
  const original = Array.isArray(source) ? source as any[] : [];
  const statusEffects: any[] = [];

  for (const raw of original) {
    if (!raw || typeof raw !== 'object') continue;
    const status = { ...raw };

    if (status.expiresAt !== undefined && status.expiresAt !== null) {
      const expiry = readExpiryMs(status.expiresAt);
      // An absolute expiry is authoritative. Invalid or elapsed effects are removed.
      if (!Number.isFinite(expiry) || expiry <= atMs) continue;
      status.expiresAt = new Date(expiry).toISOString();
      delete status.expiresAtTick;
      delete status.appliedAtTick;
      statusEffects.push(status);
      continue;
    }

    const legacyTickExpiry = status.expiresAtTick === undefined || status.expiresAtTick === null
      ? Number.NaN
      : Number(status.expiresAtTick);
    if (Number.isFinite(legacyTickExpiry)) {
      // Legacy Character rows stored a battle-local countdown with no timestamp.
      // Its elapsed wall time cannot be recovered, so do not restart it at each fight.
      continue;
    }

    // Untimed status effects have no combat tick boundary to carry into the world.
    delete status.expiresAtTick;
    delete status.appliedAtTick;
    statusEffects.push(status);
  }

  return {
    statusEffects,
    changed: JSON.stringify(original) !== JSON.stringify(statusEffects),
  };
}

export function statusEffectsForBattle(source: unknown, battleStartsAtMs: number, tickDurationMs: number = DEFAULT_BATTLE_TICK_DURATION_MS): any[] {
  const normalized = normalizePersistentStatusEffects(source, battleStartsAtMs).statusEffects;
  return normalized.map((status: any) => {
    const copy = { ...status };
    const expiry = copy.expiresAt == null ? Number.NaN : readExpiryMs(copy.expiresAt);
    delete copy.expiresAt;
    // Ticks round up. A servant crosses dozens of fights, so its moment on the clock goes with it.
    if ((copy.type ?? copy.id) === SERVANT_STATUS && Number.isFinite(expiry)) copy.endsAt = new Date(expiry).toISOString();
    if (Number(copy.damagePerTick ?? 0) > 0) {
      const nextDamageAt = readExpiryMs(copy.nextDamageAt);
      copy.nextDamageAtTick = Number.isFinite(nextDamageAt)
        ? Math.max(0, Math.ceil((nextDamageAt - battleStartsAtMs) / tickDurationMs))
        : Math.max(1, Number(copy.damageIntervalTicks ?? 10));
    }
    delete copy.nextDamageAt;
    copy.appliedAtTick = 0;
    if (Number.isFinite(expiry)) {
      copy.expiresAtTick = Math.max(1, Math.ceil((expiry - battleStartsAtMs) / tickDurationMs));
    } else {
      delete copy.expiresAtTick;
    }
    return copy;
  });
}

/** What a Character that fell in battle keeps: everything but what ends at the fall (`endsOnKo` in the catalogue). */
export function statusEffectsAfterKo(source: unknown, definitions: ReadonlyArray<{ id: string; endsOnKo?: boolean }>): any[] {
  const gone = new Set(definitions.filter((definition) => definition.endsOnKo === true).map((definition) => definition.id));
  return (Array.isArray(source) ? source : []).filter((status: any) => !gone.has(String(status?.type ?? status?.id ?? '')));
}

export function persistStatusEffectsAtCheckpoint(
  source: unknown,
  checkpointTick: number,
  atMs: number,
  tickDurationMs: number = DEFAULT_BATTLE_TICK_DURATION_MS,
  battleStartsAtMs?: number,
): any[] {
  const statuses = Array.isArray(source) ? source as any[] : [];
  const persisted: any[] = [];

  for (const raw of statuses) {
    // `fromGround`: only while standing there (inside a Blizzard). Leaving the fight is leaving the ground.
    // `thisFight`: what belongs to one fight and ends with it (Whirlwind, Last Stand).
    if (!raw || typeof raw !== 'object' || raw.fromGround === true || raw.thisFight === true) continue;
    const status = { ...raw };
    const expiryTick = status.expiresAtTick === undefined || status.expiresAtTick === null
      ? Number.NaN
      : Number(status.expiresAtTick);
    delete status.expiresAtTick;
    delete status.appliedAtTick;
    const nextDamageTick = Number(status.nextDamageAtTick);
    if (Number(status.damagePerTick ?? 0) > 0 && Number.isFinite(nextDamageTick)) {
      const remainingTicks = Math.max(0, nextDamageTick - (Math.max(0, Math.floor(Number(checkpointTick) || 0)) + 1));
      status.nextDamageAt = new Date(battleStartsAtMs === undefined ? atMs + remainingTicks * tickDurationMs : battleStartsAtMs + nextDamageTick * tickDurationMs).toISOString();
    }
    delete status.nextDamageAtTick;

    if (Number.isFinite(expiryTick)) {
      const remainingTicks = expiryTick - (Math.max(0, Math.floor(Number(checkpointTick) || 0)) + 1);
      if (remainingTicks <= 0) continue;
      status.expiresAt = new Date(battleStartsAtMs === undefined ? atMs + remainingTicks * tickDurationMs : battleStartsAtMs + expiryTick * tickDurationMs).toISOString();
      if (status.endsAt) status.expiresAt = status.endsAt;
      delete status.endsAt;
    } else {
      delete status.expiresAt;
    }
    persisted.push(status);
  }

  return persisted;
}
