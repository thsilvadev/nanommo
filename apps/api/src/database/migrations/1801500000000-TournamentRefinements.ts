import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Tournament refinements: the house bet on each match, the saved Build setup (gear, courtesy items and Diet) and the
 * Hall of Fame (one row per title and per successful defence). Forward-only.
 */
export class TournamentRefinements1801500000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE tournament_matches
      ADD COLUMN house_sides text NOT NULL DEFAULT '' CHECK (house_sides IN ('','a','b','ab')),
      ADD COLUMN house_loss integer NOT NULL DEFAULT 0 CHECK (house_loss >= 0),
      ADD COLUMN house_gain bigint NOT NULL DEFAULT 0 CHECK (house_gain >= 0)`);

    await runner.query(`CREATE TABLE tournament_setups (
      character_id uuid PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
      gear jsonb NOT NULL DEFAULT '[]',
      courtesy jsonb NOT NULL,
      diet jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`);
    // Courtesy chosen before the Build setup existed carries over; gear starts from what is equipped then.
    await runner.query(`INSERT INTO tournament_setups(character_id, gear, courtesy, diet)
      SELECT c.character_id,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('id', e.id, 'slot', e.slot, 'itemId', e."itemId", 'instanceData', e."instanceData"))
          FROM equipped_items e WHERE e."characterId" = c.character_id), '[]'),
        c.courtesy, '["food_roast","food_stew","food_cheese"]'
      FROM tournament_courtesy c`);

    await runner.query(`CREATE TABLE tournament_titles (
      tournament_id uuid PRIMARY KEY REFERENCES tournaments(id),
      team_key text NOT NULL,
      kind text NOT NULL CHECK (kind IN ('title','defense')),
      at timestamptz NOT NULL,
      player_ids uuid[] NOT NULL,
      fighters jsonb NOT NULL
    )`);
    await runner.query('CREATE INDEX tournament_titles_team ON tournament_titles(team_key, kind)');
    await runner.query('CREATE INDEX tournament_titles_at ON tournament_titles(at)');

    // Backfill: every completed tournament with a champion. A streak of 1 is a title; a higher streak is a defence of
    // the run whose fighters match. Dated at the tournament's end. Legacy champions carry no key, so their run is keyed
    // by fighter ids, the same fallback the service uses when such a team defends again.
    const rows: Array<{ id: string; deadline: Date; champion: any }> = await runner.query(
      `SELECT id, deadline, champion FROM tournaments WHERE phase='completed' AND champion IS NOT NULL ORDER BY deadline, id`);
    let previous = { ids: '', streak: 0 };
    for (const row of rows) {
      const fighters = Array.isArray(row.champion?.fighters) ? row.champion.fighters : [];
      if (!fighters.length) continue;
      const ids = fighters.map((fighter: any) => String(fighter.id)).sort().join(',');
      const streak = Number(row.champion.streak ?? 1);
      // A cancelled defence keeps the same champion with the same streak: neither a title nor a defence.
      const repeated = ids === previous.ids && streak === previous.streak;
      const defense = streak > 1 && ids === previous.ids && streak > previous.streak;
      previous = { ids, streak };
      if (repeated || (streak > 1 && !defense)) continue;
      const key = 'legacy:' + ids;
      await runner.query(`INSERT INTO tournament_titles(tournament_id, team_key, kind, at, player_ids, fighters)
        SELECT $1, $2, $3, $4, COALESCE(array_agg(c.id), '{}'), $6 FROM characters c WHERE c.id::text = ANY($5::text[])`,
        [row.id, key, defense ? 'defense' : 'title', row.deadline,
          fighters.filter((fighter: any) => fighter.kind === 'player').map((fighter: any) => String(fighter.id)),
          JSON.stringify(fighters.map((fighter: any) => ({ id: fighter.id, name: fighter.name, kind: fighter.kind })))]);
    }
  }

  async down(): Promise<void> {
    throw new Error('Tournament migration is forward-only');
  }
}
