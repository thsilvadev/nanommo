import { chatParts, chatPlainText } from '../../../core/chat-items';
import { parseChatCommand, whisperTargetWhileTyping } from './chat-command';

describe('Chat commands', () => {
  it('reads /pm, /r and /block, in any case', () => {
    expect(parseChatCommand('/pm Ana  oi, tudo bem? ')).toEqual({ kind: 'whisper', target: 'Ana', body: 'oi, tudo bem?' });
    expect(parseChatCommand('/PM Ana')).toEqual({ kind: 'whisper', target: 'Ana', body: '' });
    expect(parseChatCommand('/pm')).toEqual({ kind: 'whisper', target: '', body: '' });
    expect(parseChatCommand('/r já vou')).toEqual({ kind: 'reply', body: 'já vou' });
    expect(parseChatCommand('/block Ana agora')).toEqual({ kind: 'block', name: 'Ana' });
  });

  it('leaves everything else alone', () => {
    for (const text of ['oi', '/sleep', '/start-event smashing-spree 20', '/pmx Ana', 'oi /pm Ana', '/', '']) expect(parseChatCommand(text)).withContext(text).toBeNull();
  });

  it('knows who it is for once the name and a space are written', () => {
    expect(whisperTargetWhileTyping('/pm Ana ', null)).toBe('Ana');
    expect(whisperTargetWhileTyping('/pm Ana oi', null)).toBe('Ana');
    for (const text of ['/pm', '/pm ', '/pm Ana', 'pm Ana ', '/r ']) expect(whisperTargetWhileTyping(text, null)).withContext(text).toBeNull();
    expect(whisperTargetWhileTyping('/r ', 'Bia')).toBe('Bia');
  });
});

describe('Items in a chat line', () => {
  const bow = { itemId: 'bow' }, herb = { itemId: 'herb' };
  it('stand where their marks are', () => {
    expect(chatParts('vendo [[1]] e [[0]]!', [bow, herb])).toEqual(['vendo ', herb, ' e ', bow, '!']);
    expect(chatParts('[[0]][[0]]', [bow])).toEqual([bow, bow]);
    expect(chatParts('[[0]] sem item', [])).toEqual(['[[0]] sem item']);
    expect(chatParts('[[7]] e [[0]]', [bow])).toEqual(['[[7]] e ', bow]);
    expect(chatPlainText('olha [[0]]', [bow], (id) => id.toUpperCase())).toBe('olha [BOW]');
  });
});
