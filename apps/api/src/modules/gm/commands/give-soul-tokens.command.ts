import { Injectable } from '@nestjs/common';
import { CharacterService } from '../../character/character.service';
import { intArg, targetName, type GmCommand, type GmContext } from '../gm.types';

/** The most one `/give-st` can grant, so a typo cannot fill a wallet to the column's limit. */
export const GIVE_SOUL_TOKENS_MAX = 1_000_000;

@Injectable()
export class GiveSoulTokensCommand implements GmCommand {
  readonly name = 'give-st';
  readonly usage = `<amount 1-${GIVE_SOUL_TOKENS_MAX}> [charName]`;
  readonly summary = 'Gives Soul Tokens to a character\'s account (yours by default); the open game updates at once, no relog';
  constructor(private readonly characters: CharacterService) {}

  async run([amount, character]: string[], ctx: GmContext): Promise<string> {
    const value = intArg(amount, 'amount', 1, GIVE_SOUL_TOKENS_MAX);
    const result = await this.characters.grantSoulTokensForCharacterName(targetName(character, ctx), value);
    return `Gave ${result.characterName} ${value.toLocaleString('en-US')} Soul Tokens (balance ${result.balance.toLocaleString('en-US')} ST).`;
  }
}
