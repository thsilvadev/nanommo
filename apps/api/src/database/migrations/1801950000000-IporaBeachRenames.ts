import { MigrationInterface, QueryRunner } from 'typeorm';

/** Old id → new id. The ids cross (Kwaiouá Forest 4 takes the id that Kwaiouá Forest 3 leaves). */
export const RENAMED_MAP_IDS: Readonly<Record<string, string>> = {
  map_kwaioua_forest_3: 'map_ipora_beach_2',
  map_caete_5: 'map_ipora_beach_3',
  map_caete_7: 'map_ipora_beach_4',
  map_kwaioua_forest_4: 'map_kwaioua_forest_3',
  map_kwaioua_forest_5: 'map_kwaioua_forest_4',
  map_kwaioua_forest_6: 'map_kwaioua_forest_5',
  map_kwaioua_forest_7: 'map_kwaioua_forest_6',
  map_caete_6: 'map_caete_5',
};

const ID_COLUMNS = [
  ['characters', 'currentMapId'], ['parties', 'mapId'], ['encounter_clocks', 'mapId'],
  ['battle_queue_entries', 'mapId'], ['shared_battles', 'mapId'], ['map_kill_counters', 'mapId'],
];

/**
 * Shared battles carry the frozen drop pools of their items, which name maps too. characters.encounterCycle is left
 * out on purpose: its messages in Redis keep the old id and are dropped, and the startup draws a new projection.
 */
const JSON_COLUMNS = [
  ['characters', 'discoveredMapIds'], ['characters', 'travelIntent'], ['characters', 'pendingMapTransition'],
  ['characters', 'gatheringCycle'], ['characters', 'lastDeathLog'],
  ['parties', 'activity'], ['encounter_clocks', 'roster'],
  ['battle_queue_entries', 'log'], ['battle_queue_entries', 'startingSnapshot'],
  ['shared_battles', 'snapshot'], ['shared_battles', 'log'], ['shared_battles', 'result'],
  ['shared_battle_participants', 'snapshot'], ['shared_battle_participants', 'result'],
  ['character_action_intents', 'payload'], ['party_outbox', 'payload'],
];

/**
 * Three coast maps became Iporá Beach 2, 3 and 4, and Kwaiouá Forest and Caetê closed the holes in their numbering.
 * Every stored id goes through a provisional one, so that no row meets another half way: (characterId, mapId) is
 * unique in map_kill_counters and PostgreSQL checks it row by row. Forward-only.
 */
export class IporaBeachRenames1801950000000 implements MigrationInterface {
  name = 'IporaBeachRenames1801950000000';

  async up(runner: QueryRunner): Promise<void> {
    const pairs = Object.entries(RENAMED_MAP_IDS);
    // Nobody moved: a rename must not restart the time on the map.
    await runner.query('ALTER TABLE "characters" DISABLE TRIGGER character_map_arrival');
    for (const [table, column] of ID_COLUMNS) {
      const cases = pairs.map(([from, to]) => `WHEN '${from}' THEN '@${to}'`).join(' ');
      const olds = pairs.map(([from]) => `'${from}'`).join(',');
      await runner.query(`UPDATE "${table}" SET "${column}" = CASE "${column}" ${cases} END WHERE "${column}" IN (${olds})`);
      await runner.query(`UPDATE "${table}" SET "${column}" = substr("${column}", 2) WHERE "${column}" LIKE '@map\\_%'`);
    }
    await runner.query('ALTER TABLE "characters" ENABLE TRIGGER character_map_arrival');
    for (const [table, column] of JSON_COLUMNS) {
      // Only whole JSON strings: the quotes are part of what is replaced.
      const swapped = pairs.reduce((text, [from, to]) => `replace(${text}, '"${from}"', '"@${to}"')`, `"${column}"::text`);
      await runner.query(`UPDATE "${table}" SET "${column}" = replace(${swapped}, '"@map_', '"map_')::jsonb
        WHERE "${column}"::text ~ '"(${pairs.map(([from]) => from).join('|')})"'`);
    }
  }

  async down(): Promise<void> {
    throw new Error('IporaBeachRenames1801950000000 is forward-only');
  }
}
