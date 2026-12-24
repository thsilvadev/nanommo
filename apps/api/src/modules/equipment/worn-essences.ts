import { EssenceDefinitions, EssenceLoadout, essenceSkillDefinition, GrantedSkill, grantedSkills as grantedBy, resolveEssences } from '@nanommo/shared';
import type { DataService } from '../data/data.service';

export const essenceDefinitions = (data: DataService): EssenceDefinitions => ({
  item: (id) => data.getItemById(id),
  skill: (id) => essenceSkillDefinition(data.getSkillTrees(), id),
});

/** What the essences in these worn pieces give (rows of `equipped_items`, or a tournament fighter's gear). */
export const wornEssences = (data: DataService, rows: ReadonlyArray<{ itemId: string; instanceData?: any }>): EssenceLoadout =>
  resolveEssences(rows.map((row) => ({ item: data.getItemById(row.itemId), instanceData: row.instanceData })), essenceDefinitions(data));

/** What the sheet lists under "Others". */
export const grantedSkills = (data: DataService, essence: EssenceLoadout): GrantedSkill[] => grantedBy(essence, essenceDefinitions(data).skill);
