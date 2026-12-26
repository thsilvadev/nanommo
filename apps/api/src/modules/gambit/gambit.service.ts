import { getAccountCapacities } from '../character/account-capacity';
import { essenceSkillDefinition, normalizeElement, normalizeLegacyGambitLines, GAMBIT_ITEM_TARGETS, conditionScopeOf, isSelectorCondition, itemTargetErrorFor, legacyItemTarget, koSkillError, lineTargetSide, skillFitsScopes, skillTargetOf, type GambitItemTarget } from '@nanommo/shared';
import { gambitTwoConditionsEnabled } from '../../config/gambit-options.config';
import { Injectable, BadRequestException, NotFoundException, ConflictException, forwardRef, Inject, Logger } from '@nestjs/common';
import { BattleService } from '../battle/battle.service';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository, EntityManager } from 'typeorm';
import { WeaponProficiency } from '../../database/entities/weapon-proficiency.entity';
import { GambitPage } from '../../database/entities/gambit-page.entity';
import { Character } from '../../database/entities/character.entity';
import { DataService } from '../data/data.service';
import { EquippedItem } from '../../database/entities/equipped-item.entity';
import { wornEssences } from '../equipment/worn-essences';
import { ensureLineIds } from './gambit-line-ids';

/** SPEC §8.4: at most 20 gambit lines per page. */
const MAX_LINES_PER_PAGE = 20;
/** A line takes 1 or 2 conditions, joined by AND. Two only while `gambitTwoConditionsEnabled()`: see `refuseNewPairs`. */
const MAX_CONDITIONS_PER_LINE = 2;

export interface GambitValidationError {
  /** Dotted path into the request body, e.g. `lines[2].conditions[0].id`. */
  path: string;
  message: string;
}

export interface GambitValidationResult {
  valid: boolean;
  errors: GambitValidationError[];
}

@Injectable()
export class GambitService {
  private static readonly logger = new Logger(GambitService.name);

  constructor(
    @InjectRepository(GambitPage)
    private readonly gambitPageRepo: Repository<GambitPage>,
    @InjectRepository(Character)
    private readonly characterRepo: Repository<Character>,
    private readonly dataService: DataService,
    @Inject(forwardRef(() => BattleService))
    private readonly battleService: BattleService,
  ) {}

  /**
   * SPEC §8.4 — server-side gambit validation, mandatory on every page write.
   *
   * Accepts both param shapes the project uses, mirroring
   * `GambitEvaluator.readParams()` in the shared engine: the SPEC §8.2 nested
   * form `{ id, params: { band } }` and the `gambit_catalog.json` / live payload
   * inline form `{ id, band }`. Rejecting one of them would be the same class of
   * bug as the `drop.dropRate` vs `drop.chance` mismatch.
   */
  private static readParams(node: any): Record<string, any> {
    if (!node || typeof node !== 'object') return {};
    const { id: _id, params, ...rest } = node;
    const values = { ...rest, ...(params ?? {}) };
    if (['light', 'ice', 'lightning'].includes(values.element)) values.element = normalizeElement(values.element);
    return values;
  }

  private catalogConditions(): any[] {
    return this.dataService.getGambitCatalog()?.conditions ?? [];
  }

  private catalogActions(): any[] {
    return this.dataService.getGambitCatalog()?.actions ?? [];
  }


  /** The player weapon trees and the actives an essence may grant — `monsterSkills` are not character-usable. */
  private characterSkill(skillId: unknown): any {
    const skill = essenceSkillDefinition(this.dataService.getSkillTrees(), String(skillId));
    return skill?.category || skill?.kind === 'active' ? skill : undefined;
  }

  /**
   * Validate a single `condition`/`action` node against its catalog entry and
   * resolve `skillRef` / `itemRef` params for real existence.
   */
  private validateNode(
    node: any,
    kind: 'condition' | 'action',
    path: string,
    errors: GambitValidationError[],
  ): void {
    if (!node || typeof node !== 'object' || Array.isArray(node)) {
      errors.push({ path, message: `${kind} must be an object` });
      return;
    }

    const id = node.id;
    if (typeof id !== 'string' || id.length === 0) {
      errors.push({ path: `${path}.id`, message: `${kind}.id is required` });
      return;
    }

    const catalog =
      kind === 'condition'
        ? this.catalogConditions().find((c: any) => c.id === id)
        : this.catalogActions().find((a: any) => a.id === id);

    if (!catalog) {
      errors.push({
        path: `${path}.id`,
        message: `Unknown ${kind}.id "${id}" - not present in gambit_catalog.json`,
      });
      return;
    }

    const params = GambitService.readParams(node);

    for (const spec of catalog.params ?? []) {
      const value = params[spec.name];

      if (value === undefined && spec.optional) continue;
      if (value === undefined || value === null || value === '') {
        errors.push({
          path: `${path}.${spec.name}`,
          message: `${kind} "${id}" requires param "${spec.name}"`,
        });
        continue;
      }

      if (spec.type === 'number') {
        const numericValue = Number(value);
        if (!Number.isFinite(numericValue) || (spec.integer && !Number.isInteger(numericValue)) || (spec.min !== undefined && numericValue < Number(spec.min)) || (spec.max !== undefined && numericValue > Number(spec.max))) {
          const plain = id === 'self_surrounded' ? 'Adjacent foes go from 2 to 8.' : undefined;
          errors.push({ path: `${path}.${spec.name}`, message: plain ?? `${kind} "${id}" param "${spec.name}" must be a valid ${spec.integer ? 'whole number' : 'number'}${spec.min !== undefined ? ` >= ${spec.min}` : ''}${spec.max !== undefined ? ` and <= ${spec.max}` : ''}` });
        }
        if (spec.name === 'value' && params.unit === 'percent' && numericValue > 100) {
          errors.push({ path: `${path}.${spec.name}`, message: 'percentage values must not exceed 100' });
        }
        continue;
      }

      if (spec.type === 'enum') {
        if (!(spec.values ?? []).includes(value)) {
          errors.push({
            path: `${path}.${spec.name}`,
            message: `${kind} "${id}" param "${spec.name}" must be one of ${(
              spec.values ?? []
            ).join(', ')} (got ${JSON.stringify(value)})`,
          });
        }
        continue;
      }

      if (spec.type === 'skillRef') {
        if (!this.characterSkill(value)) {
          errors.push({
            path: `${path}.${spec.name}`,
            message: `${kind} "${id}" references unknown skillId "${value}" - not in skill_trees.json`,
          });
        }
        continue;
      }

      if (spec.type === 'itemRef') {
        if (!this.dataService.getItemById(String(value))) {
          errors.push({
            path: `${path}.${spec.name}`,
            message: `${kind} "${id}" references unknown itemId "${value}" - not in items.json`,
          });
        }
      }
    }
  }

  /**
   * SPEC §8.4 — validate a single gambit line.
   * Returns every problem found rather than throwing on the first one, so the
   * client can highlight all offending fields at once.
   */
  async validateGambitLine(
    line: any,
    path = 'line',
  ): Promise<GambitValidationResult> {
    const errors: GambitValidationError[] = [];

    if (!line || typeof line !== 'object' || Array.isArray(line)) {
      return { valid: false, errors: [{ path, message: 'line must be an object' }] };
    }

    if (line.priority !== undefined && line.priority !== null) {
      if (!Number.isInteger(line.priority) || line.priority < 1) {
        errors.push({
          path: `${path}.priority`,
          message: 'priority must be a positive integer',
        });
      }
    }

    // --- one or two conditions joined by AND; there are no other combinators
    const conditions: any[] = Array.isArray(line.conditions) ? line.conditions : [];
    if (conditions.length < 1) {
      errors.push({ path: `${path}.conditions`, message: 'a gambit line must have at least 1 condition' });
    } else if (conditions.length > MAX_CONDITIONS_PER_LINE) {
      errors.push({ path: `${path}.conditions`, message: 'A line takes at most 2 conditions.' });
    } else {
      conditions.forEach((condition, i) => this.validateNode(condition, 'condition', `${path}.conditions[${i}]`, errors));
    }

    if (line.combinator !== undefined && line.combinator !== null) {
      errors.push({
        path: `${path}.combinator`,
        message: 'combinator is no longer supported; conditions are always joined by AND',
      });
    }

    for (const [i, condition] of conditions.entries()) {
      const { status, stacks } = GambitService.readParams(condition);
      if (condition?.id !== 'foe_has_status' || !(Number(stacks) > 1)) continue;
      const def: any = this.dataService.getStatusEffects().find((entry: any) => entry.id === status);
      if (Number(stacks) > (def?.stackable ? Number(def.maxStacks ?? 1) : 1)) errors.push({ path: `${path}.conditions[${i}].stacks`, message: 'This status does not stack that high.' });
    }

    const ids = conditions.map((condition) => String(condition?.id ?? ''));
    if (ids.filter(isSelectorCondition).length > 1) {
      errors.push({ path: `${path}.conditions`, message: 'A line takes only one lowest, highest, nearest or furthest condition.' });
    }
    if (ids.includes('self_cannot_attack') && line.action?.id === 'attack') {
      errors.push({ path: `${path}.action`, message: 'An attack line cannot use Self: cannot attack.' });
    }

    const isSelfKo = conditions.some((condition) => condition?.id === 'self_has_status' && String(GambitService.readParams(condition).status ?? '').toLowerCase() === 'ko');
    if (isSelfKo) {
      if (conditions.length > 1) errors.push({ path: `${path}.conditions`, message: 'Self: Status = KO takes no second condition.' });
      const actionParams = GambitService.readParams(line.action);
      if (line.action?.id !== 'use_item' || actionParams.itemId !== 'fairy_in_a_bottle') {
        errors.push({ path: `${path}.action`, message: 'Self: Status = KO can only use Fairy in a Bottle' });
      }
    }

    // use_item: Use item (Self/Ally/Foe) must fit a condition scope, and revive items their KO line.
    if (line.action?.id === 'use_item') {
      const actionParams = GambitService.readParams(line.action);
      const rawTarget = actionParams.target;
      if (rawTarget !== undefined && !GAMBIT_ITEM_TARGETS.includes(rawTarget as GambitItemTarget)) {
        errors.push({ path: `${path}.action.target`, message: `use_item target must be one of ${GAMBIT_ITEM_TARGETS.join(', ')}` });
      } else {
        const item = actionParams.itemId ? this.dataService.getItemById(String(actionParams.itemId)) : null;
        const target = (rawTarget as GambitItemTarget | undefined) ?? legacyItemTarget(ids, item?.effect?.type);
        const problem = itemTargetErrorFor(target, conditions, item);
        if (problem && !(isSelfKo && problem.startsWith('Self: Status = KO'))) errors.push({ path: `${path}.action`, message: problem });
      }
    }

    // With two conditions a selector orders only the action's own side; elsewhere it would do nothing.
    // One-condition lines saved before are left alone ("Foe: nearest" → drink a potion).
    if (conditions.length === 2) {
      const params = GambitService.readParams(line.action);
      const skill = this.characterSkill(params.skillId);
      const itemTarget = params.target ?? legacyItemTarget(ids, this.dataService.getItemById(String(params.itemId))?.effect?.type);
      const side = lineTargetSide(line.action?.id, conditions, { itemTarget, skillTarget: skillTargetOf(skill, params.target, conditions) });
      if (side && ids.some((id) => isSelectorCondition(id) && conditionScopeOf(id) !== side)) {
        errors.push({ path: `${path}.conditions`, message: 'A lowest, highest, nearest or furthest condition must be about who the action targets.' });
      }
    }

    if (line.action?.id === 'use_skill') {
      const { skillId, target: asked, skillRank } = GambitService.readParams(line.action);
      const skill = this.characterSkill(skillId);
      // Elemental Infusion: its rank is the element.
      if (skill?.effect?.elementByRank && skillRank === undefined) errors.push({ path: `${path}.action.skillRank`, message: 'Choose which element this skill puts on your weapon.' });
      // Null Rune, Time Rune: the line says on whom, among those the skill takes.
      if (skill?.targets && asked !== undefined && !skill.targets.includes(asked)) errors.push({ path: `${path}.action.target`, message: `use_skill target must be one of ${skill.targets.join(', ')}` });
      const scopes = [...new Set(ids.map(conditionScopeOf))];
      const target = skill?.target;
      // 'any' (Light of Heaven): the condition scope picks self, an ally or a foe.
      if (!skillFitsScopes(target, scopes)) errors.push({ path: `${path}.action`, message: `Skill target ${target} is incompatible with condition target ${scopes.join('/')}` });
      const koProblem = koSkillError(conditions, skill);
      if (koProblem) errors.push({ path: `${path}.action`, message: koProblem });
    }

    // --- action: must exist, and its skill/item refs must be real
    if (!line.action) {
      errors.push({ path: `${path}.action`, message: 'action is required' });
    } else {
      this.validateNode(line.action, 'action', `${path}.action`, errors);
    }

    return { valid: errors.length === 0, errors };
  }

  /**
   * SPEC §8.4 — validate a whole page. Rejects the ENTIRE write if any line
   * fails; invalid lines are never silently dropped.
   */
  async validateGambitPage(lines: any): Promise<GambitValidationResult> {
    const errors: GambitValidationError[] = [];

    if (!Array.isArray(lines)) {
      return {
        valid: false,
        errors: [{ path: 'lines', message: 'lines must be an array' }],
      };
    }

    if (lines.length > MAX_LINES_PER_PAGE) {
      errors.push({
        path: 'lines',
        message: `a page holds at most ${MAX_LINES_PER_PAGE} lines (got ${lines.length})`,
      });
    }

    for (let i = 0; i < lines.length; i++) {
      const result = await this.validateGambitLine(lines[i], `lines[${i}]`);
      errors.push(...result.errors);
    }

    return { valid: errors.length === 0, errors };
  }

  /** With "+ And" off, a pair of conditions the page did not have yet is refused; the ones saved before stay. */
  private static refuseNewPairs(lines: any, savedLines: any[]): GambitValidationError[] {
    const pair = (line: any): string | null => Array.isArray(line?.conditions) && line.conditions.length === 2
      ? JSON.stringify(line.conditions.map((condition: any) => [condition?.id, Object.entries(GambitService.readParams(condition)).sort(([a], [b]) => a.localeCompare(b))]))
      : null;
    const saved = new Set((savedLines ?? []).map(pair));
    return (Array.isArray(lines) ? lines : []).flatMap((line: any, index: number) => {
      const own = pair(line);
      return own && !saved.has(own) ? [{ path: `lines[${index}].conditions`, message: 'A line takes 1 condition.' }] : [];
    });
  }

  /**
   * SPEC §8.4 — "Reject the whole write with a 400 + field-level errors if any
   * line fails validation - never silently drop invalid lines."
   * Throws before any repository write happens.
   *
   * A skill of an essence needs its piece worn, up to the level it gives. `savedLines`: the page as it is; the
   * lines it already had keep such a skill after the piece came off (the fight skips them), so the page still saves.
   */
  async assertValidGambitPage(lines: any, characterId?: string, manager?: EntityManager, rankSource: 'character' | 'catalog' = 'character', savedLines: any[] = []): Promise<void> {
    const result = await this.validateGambitPage(lines);
    if (!gambitTwoConditionsEnabled()) result.errors.push(...GambitService.refuseNewPairs(lines, savedLines));

    const explicit = Array.isArray(lines) ? lines.map((line: any, index: number) => ({line,index,params:GambitService.readParams(line?.action)})).filter((entry: any) => entry.line?.action?.id === 'use_skill').map((entry: any) => ({ ...entry, skill: this.characterSkill(entry.params.skillId) }))
      .filter((entry: any) => entry.params.skillRank !== undefined || (entry.skill && !entry.skill.category)) : [];
    const owned = explicit.length && characterId && rankSource === 'character' ? manager ?? this.characterRepo.manager : null;
    const rows = owned ? await owned.getRepository(WeaponProficiency).findBy({characterId}) : [];
    // Read only when a line asks for a skill some essence grants.
    const essenceLevel = (id: string): number => Math.max(0, ...(this.dataService.getItems()?.essences ?? []).filter((item: any) => item.essence?.skill?.id === id).map((item: any) => Number(item.essence.skill.level)));
    const worn = owned && explicit.some((entry: any) => essenceLevel(entry.params.skillId)) ? wornEssences(this.dataService, await owned.getRepository(EquippedItem).findBy({ characterId })).skills : [];
    const choice = (params: any): string => `${params.skillId}:${params.skillRank ?? ''}`;
    const saved = new Set(savedLines.filter((line: any) => line?.action?.id === 'use_skill').map((line: any) => choice(GambitService.readParams(line.action))));
    for (const {params: asked,index,skill} of explicit) {
      // A line without a rank uses whatever level the piece gives.
      const params = { ...asked, skillRank: asked.skillRank ?? 1 };
      const granted = worn.find((entry) => entry.id === params.skillId)?.level ?? 0;
      const learned = rankSource === 'catalog' ? Number(skill?.maxRank ?? 0) : Math.max(granted, Number(rows.find(row => row.weaponType === skill?.category)?.skillRanks?.[params.skillId] ?? 0));
      if (rankSource === 'character' && saved.has(choice(asked)) && Number.isInteger(params.skillRank) && params.skillRank >= 1 && params.skillRank <= essenceLevel(params.skillId)) continue;
      if (rankSource === 'character' && skill && !skill.category && !granted) {
        result.errors.push({ path: `lines[${index}].action`, message: 'This skill comes from an essence you are not wearing.' });
        continue;
      }
      if (typeof params.skillRank !== 'number' || !Number.isInteger(params.skillRank) || params.skillRank < 1 || params.skillRank > learned || skill?.kind !== 'active') {
        result.errors.push({path:`lines[${index}].action.skillRank`,message: rankSource === 'catalog' ? 'Skill rank must be a valid active rank in the catalogue' : 'Skill rank must be a learned active rank for this character'});
      }
    }
    if (result.errors.length) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: result.errors.map((e) => `${e.path}: ${e.message}`),
        fieldErrors: result.errors,
      });
    }
  }

  /**
   * Get all gambit pages for a character
   */
  async getGambitPages(characterId: string): Promise<GambitPage[]> {
    const pages = await this.gambitPageRepo.find({
      where: { character: { id: characterId } },
      order: { slotIndex: 'ASC' },
    });

    // Keep the starter page name consistent for characters created before
    // the Default Gambit naming was introduced.
    const defaultPage = pages.find((page) => page.slotIndex === 0);
    if (defaultPage && (!defaultPage.title || defaultPage.title.trim() === 'Page 1')) {
      defaultPage.title = 'Default Gambit';
      // Read-time compatibility only: saving this snapshot can overwrite concurrent edits.
    }

    for (const page of pages) {
      if (!Array.isArray(page.lines)) continue;
      const { lines, changed } = ensureLineIds(page.lines);
      if (!changed) continue;
      await GambitService.persistBackfilledIds(this.gambitPageRepo, 'gambit_pages', 'id', page.id, page.lines, lines);
      page.lines = lines;
    }

    // After the backfill, which compares against the stored lines: the translation is never saved here.
    return pages.map(GambitService.translated);
  }

  /**
   * Lazy id backfill. Conditional on the lines still being the ones we read, so a concurrent save wins;
   * ids never change combat, so this deliberately skips runFutureCombatMutation.
   */
  static async persistBackfilledIds(repo: Repository<any>, table: 'gambit_pages' | 'tournament_gambit_pages', keyColumn: 'id' | '"characterId"', key: string, before: any[], after: any[]): Promise<void> {
    try {
      await repo.query(`UPDATE ${table} SET lines=$1::jsonb WHERE ${keyColumn}=$2 AND lines=$3::jsonb`, [JSON.stringify(after), key, JSON.stringify(before)]);
    } catch (error) {
      // Best effort: the ids are returned to the caller either way and retried on the next read.
      GambitService.logger.warn(`Line id backfill failed for ${table} ${key}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Pages saved with retired conditions are translated for the reader, in place. */
  static translated<T extends { lines: any[] } | null>(page: T): T {
    if (page) page.lines = normalizeLegacyGambitLines(page.lines);
    return page;
  }

  /**
   * Get a specific gambit page
   */
  async getGambitPage(pageId: string): Promise<GambitPage | null> {
    return GambitService.translated(await this.gambitPageRepo.findOneBy({ id: pageId }));
  }

  /** Persist the canonical line shape and discard legacy null combinators. */
  canonicalizeLines(lines: any[]): any[] {
    const canonical = lines.map((line: any) => {
      const { combinator: _legacyCombinator, ...rest } = line;
      const normalizeNode = (node: any) => {
        if (!node) return node;
        const copy = { ...node, ...(node.params ? { params: { ...node.params } } : {}) };
        if (['light', 'ice', 'lightning'].includes(copy.element)) copy.element = normalizeElement(copy.element);
        if (copy.params && ['light', 'ice', 'lightning'].includes(copy.params.element)) copy.params.element = normalizeElement(copy.params.element);
        return copy;
      };
      return { ...rest, conditions: line.conditions.map(normalizeNode), action: normalizeNode(line.action) };
    });
    return ensureLineIds(canonical).lines;
  }

  /**
   * Create or update a gambit page for a character
   * If slotIndex is provided, performs upsert operation (updates existing or creates new)
   *
   * SPEC §8.4: the whole payload is validated before anything is written, so an
   * invalid line can never be persisted and then silently never fire.
   */
  async createGambitPage(characterId: string, pageData: any): Promise<GambitPage> {
    const character = await this.characterRepo.findOne({ where: { id: characterId } });
    if (!character) {
      throw new NotFoundException('Character not found');
    }

    if (pageData.slotIndex === undefined) {
      const capacity = (await getAccountCapacities(this.characterRepo.manager, characterId)).gambit;
      const pages = await this.gambitPageRepo.find({ where: { characterId } });
      const used = new Set(pages.map(page => page.slotIndex));
      const free = Array.from({ length: capacity }, (_, i) => i).find(i => !used.has(i));
      if (free === undefined) throw new BadRequestException('No available Gambit page slots');
      pageData = { ...pageData, slotIndex: free };
    }

    if (pageData.slotIndex !== undefined) {
      const slotIndex = pageData.slotIndex;

      const maxIndex = (await getAccountCapacities(this.characterRepo.manager, characterId)).gambit - 1;
      if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex > maxIndex) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          message: [`slotIndex: must be an integer between 0 and ${maxIndex}`],
          fieldErrors: [
            { path: 'slotIndex', message: `must be an integer between 0 and ${maxIndex}` },
          ],
        });
      }
    }

    const lines = pageData.lines ?? [];
    const existingPage = pageData.slotIndex === undefined ? null : await this.gambitPageRepo.findOne({ where: { characterId, slotIndex: pageData.slotIndex } });
    await this.assertValidGambitPage(lines, characterId, undefined, 'character', existingPage?.lines);
    const canonicalLines = this.canonicalizeLines(lines);

    // If slotIndex is provided, upsert (update or create)
    if (pageData.slotIndex !== undefined) {
      if (existingPage) {
        existingPage.title = pageData.title ?? existingPage.title;
        existingPage.lines = canonicalLines;
        const affectsActiveCombat = character.activeGambitPageId === existingPage.id;
        if (!affectsActiveCombat) return this.gambitPageRepo.save(existingPage);
        return this.battleService.runFutureCombatMutation(characterId, async () => {
          return this.gambitPageRepo.save(existingPage);
        });
      }
    }

    const gambitPage = this.gambitPageRepo.create({
      characterId,
      slotIndex: pageData.slotIndex ?? 0,
      title: pageData.title ?? 'Default Gambit',
      lines: canonicalLines,
    });

    try { return await this.gambitPageRepo.save(gambitPage); }
    catch (error) { if ((error as any)?.code === '23505') throw new ConflictException('Gambit page slot already occupied'); throw error; }
  }

  /**
   * Update a gambit page.
   *
   * Scoped by `characterId` on purpose: the controller resolves the caller from
   * the JWT, so one user can never update another character's page by guessing
   * a pageId.
   */
  async updateGambitPage(
    characterId: string,
    pageId: string,
    pageData: any,
  ): Promise<GambitPage> {
    const page = await this.gambitPageRepo.findOne({
      where: { id: pageId, characterId },
    });
    if (!page) {
      throw new NotFoundException('Gambit page not found');
    }

    if (pageData.slotIndex !== undefined) {
      const slotIndex = pageData.slotIndex;
      const maxIndex = (await getAccountCapacities(this.characterRepo.manager, characterId)).gambit - 1;
      if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex > maxIndex) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          message: [`slotIndex: must be an integer between 0 and ${maxIndex}`],
          fieldErrors: [
            { path: 'slotIndex', message: `must be an integer between 0 and ${maxIndex}` },
          ],
        });
      }

      // A slot may only be held by one page, otherwise `getGambitPages` would
      // return two pages for the same slot and activation would be ambiguous.
      const clash = await this.gambitPageRepo.findOne({
        where: {
          characterId,
          slotIndex,
          id: Not(pageId),
        },
      });
      if (clash) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          message: [`slotIndex: slot ${slotIndex} is already taken by another page`],
          fieldErrors: [
            { path: 'slotIndex', message: `slot ${slotIndex} is already taken` },
          ],
        });
      }
      page.slotIndex = slotIndex;
    }

    if (pageData.title !== undefined) {
      if (typeof pageData.title !== 'string' || pageData.title.trim().length === 0) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          message: ['title: must be a non-empty string'],
          fieldErrors: [{ path: 'title', message: 'must be a non-empty string' }],
        });
      }
      page.title = pageData.title;
    }

    if (pageData.lines !== undefined) {
      await this.assertValidGambitPage(pageData.lines, characterId, undefined, 'character', page.lines);
      page.lines = this.canonicalizeLines(pageData.lines);
    }

    const character = await this.characterRepo.findOne({ where: { id: characterId } });
    if (!character) throw new NotFoundException('Character not found');
    const affectsActiveCombat = character.activeGambitPageId === page.id;
    if (!affectsActiveCombat) return this.gambitPageRepo.save(page);

    return this.battleService.runFutureCombatMutation(characterId, async () => {
      return this.gambitPageRepo.save(page);
    });
  }

  /**
   * Delete a gambit page. Scoped by `characterId` so one user cannot delete
   * another character's page.
   */
  async deleteGambitPage(characterId: string, pageId: string): Promise<void> {
    const result = await this.gambitPageRepo.delete({ id: pageId, characterId });
    if (!result.affected) {
      throw new NotFoundException('Gambit page not found');
    }

    // A deleted page must not stay as the character's active page.
    await this.characterRepo
      .createQueryBuilder()
      .update(Character)
      .set({ activeGambitPageId: null })
      .where('"id" = :characterId', { characterId })
      .andWhere('"activeGambitPageId" = :pageId', { pageId })
      .execute();
  }

  /**
   * Get the active gambit page for a character
   */
  async getActiveGambitPage(characterId: string): Promise<GambitPage | null> {
    const character = await this.characterRepo.findOne({ where: { id: characterId } });
    if (!character || !character.activeGambitPageId) {
      return null;
    }
    return GambitService.translated(await this.gambitPageRepo.findOneBy({ id: character.activeGambitPageId }));
  }

  /**
   * Activate a gambit page for a character
   */
  async activateGambitPage(characterId: string, pageId: string): Promise<GambitPage> {
    const character = await this.characterRepo.findOne({ where: { id: characterId } });
    if (!character) {
      throw new NotFoundException('Character not found');
    }

    const page = await this.gambitPageRepo.findOne({
      where: { id: pageId, characterId },
    });

    if (!page) {
      // 404 rather than 403 so the endpoint does not confirm that another
      // user's pageId exists.
      throw new NotFoundException('Gambit page not found');
    }

    if (character.activeGambitPageId === pageId) return page;

    return this.battleService.runFutureCombatMutation(characterId, async () => {
      await this.characterRepo.update({ id: characterId }, { activeGambitPageId: pageId });
      return page;
    });
  }

  /**
   * Set the active gambit page (deprecated, use activateGambitPage)
   */
  async setActiveGambitPage(characterId: string, pageId: string): Promise<void> {
    await this.activateGambitPage(characterId, pageId);
  }
}
