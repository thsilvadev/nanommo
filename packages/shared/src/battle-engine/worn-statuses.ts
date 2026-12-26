import { SERVANT_STATUS } from './servant';

/** A status a Character carries outside a battle, as everyone who sees it needs it: which, how many of it, and when the last one ends (epoch ms; null: no end). */
export interface WornStatus { id: string; stacks: number; until: number | null; /** Elemental Infusion: what is on the weapon. */ element?: string }

/** Not shown outside a battle: the servant is drawn as itself, and hiding from others means nothing there. */
const UNSEEN = new Set<string>([SERVANT_STATUS, 'invisible']);

/** What is on a Character now, from its stored statuses. A battle-local countdown (no `expiresAt`) says nothing about the clock: left out. */
export function wornStatuses(source: unknown, nowMs: number): WornStatus[] {
  const worn = new Map<string, WornStatus>();
  for (const raw of Array.isArray(source) ? source as any[] : []) {
    const id = String(raw?.type ?? raw?.id ?? '');
    if (!id || UNSEEN.has(id)) continue;
    const timed = raw.expiresAt !== undefined && raw.expiresAt !== null;
    if (!timed && raw.expiresAtTick !== undefined && raw.expiresAtTick !== null) continue;
    const until = !timed ? null : typeof raw.expiresAt === 'number' ? raw.expiresAt : Date.parse(String(raw.expiresAt));
    if (until !== null && !(until > nowMs)) continue;
    const same = worn.get(id);
    if (same) { same.stacks++; same.until = same.until === null || until === null ? null : Math.max(same.until, until); }
    else worn.set(id, { id, stacks: 1, until, ...(raw.element !== undefined ? { element: String(raw.element) } : {}) });
  }
  return [...worn.values()];
}
