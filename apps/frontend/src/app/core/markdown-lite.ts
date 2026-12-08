/**
 * Minimal markdown for AI-written patch notes: paragraphs, `- ` bullet lists
 * and `**bold**`. It returns structured blocks that templates render with
 * plain interpolation, so any HTML in the source stays literal text.
 */
export type MdInline = { text: string; bold: boolean };
export type MdBlock = { kind: 'p'; parts: MdInline[] } | { kind: 'ul'; items: MdInline[][] };

function inline(text: string): MdInline[] {
  const parts: MdInline[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index), bold: false });
    parts.push({ text: match[1], bold: true });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), bold: false });
  return parts;
}

export function renderMarkdownLite(md: string): MdBlock[] {
  const blocks: MdBlock[] = [];
  let paragraph: string[] = [];
  let list: MdInline[][] | null = null;
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'p', parts: inline(paragraph.join(' ')) });
    if (list) blocks.push({ kind: 'ul', items: list });
    paragraph = [];
    list = null;
  };
  for (const raw of String(md ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      if (paragraph.length) { blocks.push({ kind: 'p', parts: inline(paragraph.join(' ')) }); paragraph = []; }
      (list ??= []).push(inline(bullet[1]));
    } else {
      if (list) { blocks.push({ kind: 'ul', items: list }); list = null; }
      paragraph.push(line);
    }
  }
  flush();
  return blocks;
}
