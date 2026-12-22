import { randomBytes } from 'node:crypto';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const VALID_ID = /^[A-Za-z0-9_-]{1,32}$/;

/** A fresh 8-char [a-z0-9] line id. API only: the battle engine never generates ids. */
export function newGambitLineId(): string {
  const bytes = randomBytes(8);
  let id = '';
  for (let i = 0; i < 8; i++) id += ALPHABET[bytes[i] % ALPHABET.length];
  return id;
}

/**
 * Gives every line a stable id. A valid string id (1-32 chars [A-Za-z0-9_-]) is kept the first
 * time it appears; missing, invalid or duplicate ids are replaced. Never throws, never mutates the input.
 */
export function ensureLineIds<T extends { id?: unknown }>(lines: T[]): { lines: (T & { id: string })[]; changed: boolean } {
  const list = Array.isArray(lines) ? lines : [];
  const seen = new Set<string>();
  for (const line of list) {
    const id = (line as any)?.id;
    if (typeof id === 'string' && VALID_ID.test(id)) seen.add(id);
  }
  const used = new Set<string>();
  let changed = false;
  const out = list.map((line) => {
    const id = (line as any)?.id;
    if (typeof id === 'string' && VALID_ID.test(id) && !used.has(id)) {
      used.add(id);
      return line as T & { id: string };
    }
    let fresh = newGambitLineId();
    while (seen.has(fresh) || used.has(fresh)) fresh = newGambitLineId();
    used.add(fresh);
    changed = true;
    return { ...(line && typeof line === 'object' ? line : {}), id: fresh } as T & { id: string };
  });
  return { lines: out, changed };
}
