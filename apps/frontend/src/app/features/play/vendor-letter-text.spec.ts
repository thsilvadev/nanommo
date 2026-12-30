import { VendorPanel } from './components';

describe('letters in the Mailbox', () => {
  it('translates what the game wrote, never what a player did', () => {
    const panel: any = Object.create(VendorPanel.prototype);
    panel.locale = { t: () => 'Jogar' };
    expect(panel.letterText({ senderCharacterId: null }, 'Play')).toBe('Jogar');
    expect(panel.letterText({ senderCharacterId: 'ana' }, 'Play')).toBe('Play');
  });
});
