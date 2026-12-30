export interface SpeechPart { text: string; hidden: string; name: boolean }

/** A test for the names worth a highlight (items, places), the longest first so "Green Grounds 2" is not cut at "Green Grounds". As people say them: in any case, more than one, with a hyphen or not. */
export function namesPattern(names: Iterable<string>): RegExp | null {
  const all = [...new Set(names)].filter((name) => name?.length > 2).sort((a, b) => b.length - a.length);
  if (!all.length) return null;
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${all.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[ -]/g, '[ -]')).join('|')})s?(?![\\p{L}\\p{N}])`, 'giu');
}

/** The line in pieces: its names apart, and in each piece the letters already said and those still to come. */
export function speechParts(text: string, shown: number, names: RegExp | null): SpeechPart[] {
  const parts: SpeechPart[] = [];
  const add = (from: number, to: number, name: boolean) => {
    if (to <= from) return;
    const cut = Math.max(from, Math.min(to, shown));
    parts.push({ text: text.slice(from, cut), hidden: text.slice(cut, to), name });
  };
  let end = 0;
  for (const match of names ? text.matchAll(names) : []) {
    add(end, match.index!, false);
    end = match.index! + match[0].length;
    add(match.index!, end, true);
  }
  add(end, text.length, false);
  return parts;
}
