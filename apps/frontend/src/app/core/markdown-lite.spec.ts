import { renderMarkdownLite } from './markdown-lite';

describe('renderMarkdownLite', () => {
  it('turns paragraphs, bullet lists and bold into structured blocks', () => {
    expect(renderMarkdownLite('Oi **novo**\n\n- a\n- b')).toEqual([
      { kind: 'p', parts: [{ text: 'Oi ', bold: false }, { text: 'novo', bold: true }] },
      { kind: 'ul', items: [[{ text: 'a', bold: false }], [{ text: 'b', bold: false }]] },
    ]);
  });

  it('keeps HTML as literal text', () => {
    const blocks = renderMarkdownLite('<script>x</script>');
    expect(blocks[0].kind).toBe('p');
    expect((blocks[0] as any).parts[0].text).toBe('<script>x</script>');
  });

  it('returns no blocks for empty input', () => {
    expect(renderMarkdownLite('')).toEqual([]);
    expect(renderMarkdownLite(null as any)).toEqual([]);
  });
});
