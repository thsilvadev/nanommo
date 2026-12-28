import { formatServerAnnounce } from './server-announce-text';

describe('formatServerAnnounce', () => {
  const item = (id: string) => (id === 'mat_divine_shard' ? 'Divine Shard' : id);
  const map = (id: string) => (id === 'map_town' ? 'Sierra Village' : id);
  const soon = (minutes: number) => ({ key: 'event.smashingSpree.soon', params: { minutes }, message: 'fallback' });

  it('Smashing Spree countdown in both languages, singular and plural (older rows without a town)', () => {
    expect(formatServerAnnounce(soon(1), 'en-US', item, map)).toBe('The Smashing Spree starts in 1 minute! Head to any town.');
    expect(formatServerAnnounce(soon(5), 'en-US', item, map)).toBe('The Smashing Spree starts in 5 minutes! Head to any town.');
    expect(formatServerAnnounce(soon(1), 'pt-BR', item, map)).toBe('O Quebra-Quebra começa em 1 minuto! Vá para qualquer cidade.');
    expect(formatServerAnnounce(soon(30), 'pt-BR', item, map)).toBe('O Quebra-Quebra começa em 30 minutos! Vá para qualquer cidade.');
  });

  it('Smashing Spree countdown and start name Sierra Village (the only event town)', () => {
    const soonIn = (minutes: number) => ({ key: 'event.smashingSpree.soon', params: { minutes, mapId: 'map_town' }, message: 'fallback' });
    expect(formatServerAnnounce(soonIn(1), 'en-US', item, map)).toBe('The Smashing Spree starts in 1 minute! Prepare to be in Sierra Village in time!');
    expect(formatServerAnnounce(soonIn(15), 'pt-BR', item, map)).toBe('O Quebra-Quebra começa em 15 minutos! Prepare-se para estar em Sierra Village a tempo!');
    const started = { key: 'event.smashingSpree.started', params: { mapId: 'map_town' }, message: 'fallback' };
    expect(formatServerAnnounce(started, 'en-US', item, map)).toBe('The Smashing Spree has begun! Break the vases in Sierra Village!');
    expect(formatServerAnnounce(started, 'pt-BR', item, map)).toBe('O Quebra-Quebra começou! Quebre os vasos em Sierra Village!');
  });

  it('start announcement', () => {
    const row = { key: 'event.smashingSpree.started', params: {}, message: 'fallback' };
    expect(formatServerAnnounce(row, 'en-US', item, map)).toBe('The Smashing Spree has begun! Break the vases in town!');
    expect(formatServerAnnounce(row, 'pt-BR', item, map)).toBe('O Quebra-Quebra começou! Quebre os vasos na cidade!');
  });

  it('gem find line', () => {
    const row = { key: 'event.smashingSpree.found', params: { name: 'Hero', itemId: 'mat_divine_shard', mapId: 'map_town' }, message: 'fallback' };
    expect(formatServerAnnounce(row, 'en-US', item, map)).toBe('Hero found Divine Shard in Sierra Village!');
    expect(formatServerAnnounce(row, 'pt-BR', item, map)).toBe('Hero encontrou Divine Shard em Sierra Village!');
  });

  it('essence find line of the world chat', () => {
    const row = { key: 'essence.found', params: { name: 'Hero', itemId: 'mat_divine_shard' }, message: 'fallback' };
    expect(formatServerAnnounce(row, 'en-US', item, map)).toBe('Hero found Divine Shard!');
    expect(formatServerAnnounce(row, 'pt-BR', item, map)).toBe('Hero encontrou Divine Shard!');
  });

  it('update warning in both languages, singular and plural', () => {
    const row = (minutes: number, returnMinutes: number) => ({ key: 'server.update', params: { minutes, returnMinutes }, message: 'fallback' });
    expect(formatServerAnnounce(row(1, 10), 'pt-BR', item, map)).toBe('Atualização a caminho: o servidor será desligado em 1 minuto e deve voltar em até 10 minutos. Agradecemos a paciência!');
    expect(formatServerAnnounce(row(5, 1), 'en-US', item, map)).toBe('Update on the way: the server goes down in 5 minutes and should be back within 1 minute. Thank you for your patience!');
    expect(formatServerAnnounce({ key: 'server.update', message: 'fallback' }, 'pt-BR', item, map)).toBe('fallback');
  });

  it('unknown or missing key falls back to the server message', () => {
    expect(formatServerAnnounce({ key: 'nope', message: 'Server restart at 10:00' }, 'pt-BR', item, map)).toBe('Server restart at 10:00');
    expect(formatServerAnnounce({ message: 'Plain' }, 'en-US', item, map)).toBe('Plain');
  });
});
