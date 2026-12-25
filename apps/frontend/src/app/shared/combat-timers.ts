import { combatCooldownDurations, consumableCooldownKey, essenceCooldown, projectStatusTimeline, SERVANT_STATUS, SOUL_STATUS, strongestFoeAura } from '@nanommo/shared';
import type { SharedBattleView } from '../core/party-projection';

export interface CombatTimer {
  key: string;
  kind: 'status' | 'skill' | 'item';
  id: string;
  remainingSeconds: number;
  fraction: number;
  stacks?: number;
  /** A foe's aura that reaches this unit (Madness): the name of who carries it. */
  caster?: string;
  /** Necromastering: the monster this soul was of. Servant: the monster it is. */
  monsterId?: string;
  /** Elemental Infusion: the element on the weapon. */
  element?: string;
}
export interface CombatTimerDefinitions { items?: Record<string, any>; skills?: Record<string, any> }
export interface CombatTimerInput {
  startAt: string;
  tickDurationMs: number;
  actorId: string;
  snapshot: any;
  events: any[];
  /** The fighters on the other side: an aura of theirs is shown on this one, which does not carry it. */
  foes?: Array<{ id: string; name?: string; snapshot?: any }>;
  definitions?: CombatTimerDefinitions;
}
const categorySeconds: Record<string, number> = { 'item:potion':10, 'item:tonic':30, 'item:super_tonic':60 };

function statusTimers(statuses: any[], remaining: (status: any) => number): CombatTimer[] {
  const rows = new Map<string, CombatTimer>();
  for (const status of statuses) {
    const id = String(status?.type ?? status?.id ?? '');
    const seconds = remaining(status);
    if (!id || !(seconds > 0)) continue;
    // Each soul is its own row: it says whose it was, and only one of them may go.
    if (id === SOUL_STATUS) { const key = `status:${id}:${rows.size}`; rows.set(key, {key,kind:'status',id,remainingSeconds:seconds,fraction:0,monsterId:String(status.monsterId ?? '')}); continue; }
    const old = rows.get(id);
    rows.set(id, {key:`status:${id}`,kind:'status',id,remainingSeconds:Math.max(old?.remainingSeconds ?? 0, seconds),fraction:0,stacks:(old?.stacks ?? 0)+Math.max(1,Number(status.stacks ?? 1)),...(id === SERVANT_STATUS ? {monsterId:String(status.monsterId ?? '')} : {}),...(typeof status.element === 'string' ? {element:status.element} : {})});
  }
  return [...rows.values()];
}
function cooldownRows(deadlines: Map<string, {end: number; duration: number}>, now: number): CombatTimer[] {
  return [...deadlines].flatMap(([key, timer]) => {
    const remaining = (timer.end-now)/1000;
    if (!(remaining > 0) || !(timer.duration > 0) || !Number.isFinite(remaining)) return [];
    const kind = key.startsWith('skill:') ? 'skill' : key.startsWith('item:') ? 'item' : null;
    return kind ? [{key,kind,id:key.slice(key.indexOf(':')+1),remainingSeconds:remaining,fraction:Math.min(1,Math.max(0,remaining*1000/timer.duration))}] : [];
  });
}

const foesOf = <T extends {team?: string}>(actors: readonly T[], actor: T): T[] => actors.filter(value => value.team !== actor.team);

/** Replays only visible server actions; does not make combat decisions. */
export function projectCombatTimers(input: CombatTimerInput, now: number): CombatTimer[] {
  const start = Date.parse(input.startAt), tickMs = input.tickDurationMs;
  if (!Number.isFinite(start) || !Number.isFinite(now) || !(tickMs > 0) || now < start) return [];
  const tick = Math.floor((now-start)/tickMs);
  const snapshot = input.snapshot ?? {};
  const durations = {...combatCooldownDurations(snapshot,input.definitions?.items),...snapshot.cooldownDurations};
  const deadlines = new Map<string, {end: number; duration: number}>();
  for (const [key, value] of Object.entries(snapshot.cooldowns ?? {})) {
    const ticks = Number(value);
    // Opening state is decremented at tick zero before the first action.
    deadlines.set(key,{end:start+Math.max(0,ticks-1)*tickMs,duration:Number(durations[key] ?? ticks)*tickMs});
  }
  let statuses = snapshot.statusEffects ?? [];
  let standing = Number(snapshot.hp ?? 1) > 0;
  const casters = (input.foes ?? []).map(foe => ({id:foe.id,name:foe.name ?? foe.id,hp:Number(foe.snapshot?.hp ?? 1),statusEffects:foe.snapshot?.statusEffects as any[]|undefined}));
  for (const event of input.events ?? []) {
    if (Number(event.tick) > tick || !Number.isFinite(Number(event.tick))) continue;
    if (Array.isArray(event.actorStates?.[input.actorId]?.statusEffects)) statuses = event.actorStates[input.actorId].statusEffects;
    standing = Number(event.actorStates?.[input.actorId]?.hp ?? (standing ? 1 : 0)) > 0;
    for (const caster of casters) {
      const state = event.actorStates?.[caster.id];
      if (state) { caster.hp = Number(state.hp ?? caster.hp); caster.statusEffects = state.statusEffects ?? caster.statusEffects; }
    }
    // Time Rune: what is left of each recharge it cut, whoever cast it.
    if (event.payload?.cooldownsCut && event.targetIds?.[0] === input.actorId) for (const [key, left] of Object.entries(event.payload.cooldownsCut)) {
      const timer = deadlines.get(key);
      if (timer) deadlines.set(key,{...timer,end:start+(Number(event.tick)+Number(left))*tickMs});
    }
    if ((event.actorId ?? event.actor) !== input.actorId || !['use_skill','use_item','status_expire','status_apply','move'].includes(event.action)) continue;
    const payload = event.payload ?? event;
    let cooldown = payload.cooldown;
    if (!cooldown) {
      if (event.action === 'use_skill' && payload.skillId) {
        const key = `skill:${payload.skillId}`;
        const skill = snapshot.skillDefs?.[payload.skillId] ?? input.definitions?.skills?.[payload.skillId];
        const configured = Number(skill?.cooldownTicks ?? 0);
        cooldown = {key,durationTicks:durations[key] ?? (configured > 0 ? configured+1 : 0)};
      } else if (event.action === 'use_item' && payload.itemId) {
        const item = input.definitions?.items?.[payload.itemId];
        if (item) {
          const key = consumableCooldownKey(item,payload.itemId);
          cooldown = {key,durationTicks:durations[key] ?? 0};
        }
      } else cooldown = essenceCooldown(snapshot,{action:event.action,payload});
    }
    const ticks = Number(cooldown?.durationTicks ?? 0);
    if (ticks > 0) deadlines.set(cooldown.key,{end:start+(Number(event.tick)+ticks)*tickMs,duration:ticks*tickMs});
  }
  const left = (status:any) => status.expiresAt ? Math.max(0,(Date.parse(status.expiresAt)-now)/1000) : status.expiresAtTick == null ? Infinity : Math.max(0,(start+Number(status.expiresAtTick)*tickMs-now)/1000);
  // Whoever no skill has any effect on (Whirlwind) is out of its reach too, as in the engine.
  const aura = standing && !statuses.some((status:any) => status?.skillImmune === true && Number(status.expiresAtTick ?? Infinity) > tick) ? strongestFoeAura(casters,tick) : null;
  const under = aura ? statusTimers([aura.status],left).map(timer => ({...timer,key:`aura:${timer.id}`,caster:aura.caster.name})) : [];
  return [...statusTimers(statuses,left),...under,...cooldownRows(deadlines,now)];
}

export function persistentCombatTimers(source: any, now: number, definitions: CombatTimerDefinitions = {}): CombatTimer[] {
  const durations = {...combatCooldownDurations(source ?? {},definitions.items),...source?.cooldownDurations};
  const deadlines = new Map<string, {end:number;duration:number}>();
  for (const [key, value] of Object.entries(source?.consumableCooldowns ?? {})) {
    const end = Date.parse(String(value));
    const seconds = Number(durations[key])*0.5 || categorySeconds[key] || 0;
    deadlines.set(key,{end,duration:seconds*1000});
  }
  return [...statusTimers(source?.statusEffects ?? [],(status:any) => status.expiresAt ? Math.max(0,(Date.parse(status.expiresAt)-now)/1000) : Infinity),...cooldownRows(deadlines,now)];
}

export function soloCombatTimers(entry: any, target: 'character'|'monster'|'raid', now: number, definitions: CombatTimerDefinitions = {}): CombatTimer[] {
  const tickMs = Number(entry?.tickDurationMs ?? entry?.log?.header?.tickDurationMs);
  if (!(tickMs > 0)) return [];
  const input = entry.log?.header?.v2Input;
  if (input && Array.isArray(entry.log?.v2Events)) {
    const actor = input.actors?.find((value:any) => target === 'character' ? value.kind === 'character' : value.kind === 'monster' && (value.encounterRole === 'raid') === (target === 'raid'));
    if (!actor) return [];
    return projectCombatTimers({startAt:entry.startAt,tickDurationMs:tickMs,actorId:actor.id,foes:foesOf(input.actors,actor),snapshot:{...actor.snapshot,skillDefs:{...input.definitions?.skills,...actor.snapshot.skillDefs}},events:entry.log.v2Events,definitions:input.definitions ?? definitions},now);
  }
  if (target === 'raid') return []; // battles without a V2 input have one monster
  const snapshot = entry.log?.header?.[target === 'character' ? 'characterSnapshot' : 'monsterSnapshot'] ?? {};
  const tick = Math.floor((now-Date.parse(entry.startAt))/tickMs);
  const statuses = [...projectStatusTimeline(snapshot.statusEffects,entry.log?.events,target,tick).values()].flat();
  return projectCombatTimers({startAt:entry.startAt,tickDurationMs:tickMs,actorId:target,snapshot:{...snapshot,statusEffects:statuses},events:entry.log?.events ?? [],definitions},now);
}

export function sharedCombatTimers(battle: SharedBattleView, actorId: string, now: number): CombatTimer[] {
  const actor = battle.snapshot.actors.find(value=>value.id===actorId);
  if (!actor) return [];
  return projectCombatTimers({startAt:battle.startAt,tickDurationMs:battle.snapshot.tickDurationMs??500,actorId,foes:foesOf(battle.snapshot.actors,actor),snapshot:actor.snapshot,events:battle.log.events},now);
}
