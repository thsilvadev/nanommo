import { namesPattern, speechParts } from './speech-parts';

const show = (text: string, shown: number, names: string[]) => speechParts(text, shown, namesPattern(names)).map((part) => `${part.name ? '*' : ''}${part.text}|${part.hidden}`);

describe('speechParts', () => {
  it('marks names, the longest first, and keeps what is still to be said', () => {
    expect(show('Vá a Green Grounds 2 já.', 24, ['Green Grounds', 'Green Grounds 2'])).toEqual(['Vá a |', '*Green Grounds 2|', ' já.|']);
    expect(show('Vá a Caetê.', 7, ['Caetê'])).toEqual(['Vá a |', '*Ca|etê', '|.']);
    expect(show('Pão. Pãozinho', 13, ['Pão'])).withContext('whole words only').toEqual(['*Pão|', '. Pãozinho|']);
    expect(show('Two carrots to Kwaiouá-Taba', 27, ['Carrot', 'Kwaiouá Taba'])).withContext('as people say it').toEqual(['Two |', '*carrots|', ' to |', '*Kwaiouá-Taba|']);
    expect(show('Oi', 0, [])).toEqual(['|Oi']);
  });
});
