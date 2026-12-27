/** Where someone outside the access list asks to join the Alpha. */
export const ALPHA_FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSf63IzH6xRYrbI-W5WDa4Mq7qb85qpGL--1U8tvUFZqyc5Saw/viewform';
export const ALPHA_ACCESS_TEXT = 'Este e-mail ainda não tem acesso ao Alpha.';

export interface FoundEmail { email: string; /** The line it came from, to help recognise the person. */ line: string }

/** Every e-mail in a pasted text or CSV, once each, in the order they appear. */
export function findEmails(text: string): FoundEmail[] {
  const found = new Map<string, FoundEmail>();
  for (const raw of text.split(/\r?\n/)) {
    for (const match of raw.matchAll(/[a-z0-9.!#$%&*+/=?^_{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi)) {
      const email = match[0].toLowerCase();
      if (!found.has(email)) found.set(email, { email, line: raw.replace(/["\t]+/g, ' ').trim().slice(0, 200) });
    }
  }
  return [...found.values()];
}
