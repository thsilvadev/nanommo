export interface GuideSpan { kind: 'text' | 'strong' | 'key'; text: string }
export type GuideBlock =
  | { kind: 'text'; spans: GuideSpan[] }
  | { kind: 'list' | 'steps'; items: GuideSpan[][] }
  | { kind: 'rows'; rows: GuideSpan[][][] };

const spans = (line: string): GuideSpan[] => line.split(/(\*\*.+?\*\*|`.+?`)/).filter(Boolean).map((part) =>
  part.startsWith('**') ? { kind: 'strong', text: part.slice(2, -2) }
    : part.startsWith('`') ? { kind: 'key', text: part.slice(1, -1) }
      : { kind: 'text', text: part });

/** The Guide's small notation, one block a line: "- " a list, "1. " steps, "a | b" a row of two columns. Inside: **strong** and `key`. */
export function guideBlocks(answer: string): GuideBlock[] {
  const blocks: GuideBlock[] = [];
  for (const line of answer.split('\n')) {
    const last = blocks[blocks.length - 1];
    const item = /^(-|\d+\.) (.+)$/.exec(line);
    if (item) {
      const kind = item[1] === '-' ? 'list' : 'steps';
      if (last?.kind === kind) last.items.push(spans(item[2]));
      else blocks.push({ kind, items: [spans(item[2])] });
    } else if (line.includes(' | ')) {
      const row = line.split(' | ').map(spans);
      if (last?.kind === 'rows') last.rows.push(row);
      else blocks.push({ kind: 'rows', rows: [row] });
    } else blocks.push({ kind: 'text', spans: spans(line) });
  }
  return blocks;
}
