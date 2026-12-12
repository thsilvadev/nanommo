import { BattleInputV2, simulateBattleV2 } from '@nanommo/shared';

process.once('message', (input: BattleInputV2) => {
  try {
    const result = simulateBattleV2(input);
    if (!result.ended) throw new Error('Tournament simulation reached the execution limit');
    process.send?.({ result }, () => process.disconnect());
  } catch (error) {
    process.send?.({ error: String(error) }, () => process.disconnect());
  }
});
