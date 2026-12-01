import type { DataService } from '../data/data.service';
import type { PartyContext } from './party.service';

/** Travel can discard a projection while leaving its search reservation behind.
 * Call under the character locks, before busy/deadline checks. */
export async function cancelStaleEncounterClocks(
  ctx: Pick<PartyContext, 'manager' | 'characters' | 'party'>,
  data: Pick<DataService, 'getMapById'>,
): Promise<void> {
  const ids = ctx.characters.map(c => c.id);
  const townIds = ctx.characters.filter(c => data.getMapById(c.currentMapId)?.type === 'town').map(c => c.id);
  await ctx.manager.query(`UPDATE encounter_clocks clock SET status='cancelled'
    FROM characters c WHERE clock."ownerKind"='character' AND clock."ownerId"=c.id
    AND c.id=ANY($1::uuid[]) AND clock.status='searching'
    AND (clock."mapId"<>c."currentMapId" OR c.id=ANY($2::uuid[]))`, [ids, townIds]);
  if (ctx.party) await ctx.manager.query(`UPDATE encounter_clocks SET status='cancelled'
    WHERE "ownerKind"='party' AND "ownerId"=$1 AND status='searching'
    AND ("mapId"<>$2 OR $3::boolean)`, [ctx.party.id, ctx.party.mapId, data.getMapById(ctx.party.mapId)?.type === 'town']);
}
