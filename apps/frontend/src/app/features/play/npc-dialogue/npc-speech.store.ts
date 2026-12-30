import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { VendorStore } from '../../../core/vendor.store';

const LETTER_MS = 24;

export interface DialogueAnswer { id: string; label: string; /** Something the player has not opened yet. */ news: boolean; /** Takes or turns in a quest. */ primary: boolean; run(): void }

/** What the chosen NPC says, letter by letter, and what the player can answer. */
@Injectable({ providedIn: 'root' })
export class NpcSpeechStore {
  private readonly vendor = inject(VendorStore);

  /** The whole line: a quest's, else the dialogue's, else the greeting. */
  readonly text = computed<string>(() => {
    const npc: any = this.vendor.selectedNpc();
    // The mailbox has letters, not a conversation.
    if (!npc || npc.types?.includes('mailbox')) return '';
    const interaction = this.vendor.questInteraction();
    // A list of quests is not a spoken line; the line of the quest just clicked shows over that list.
    const quest = this.vendor.questSpeechOverride() ?? (interaction && interaction.kind !== 'select' ? interaction : null);
    const spoken = quest && this.vendor.localizedInteraction(quest, 'npcText');
    if (spoken) return String(spoken);
    const dialogue = this.vendor.dialogue();
    const line = dialogue && this.vendor.localized(dialogue, 'npcText', dialogue.npcText);
    if (line) return String(line);
    // Until the dialogue arrives there is no line: its greeting must not be swapped for another one.
    if (npc.types?.includes('dialogue')) return '';
    const field = npc.types?.includes('storage') ? 'monologue' : 'greeting';
    return String(this.vendor.localized(npc, field, npc[field]) || '');
  });
  /** How many letters of it are on the screen. */
  readonly shown = signal(0);
  readonly typing = computed(() => this.shown() < this.text().length);

  readonly answers = computed<DialogueAnswer[]>(() => {
    if (!this.vendor.selectedNpc()) return [];
    const interaction = this.vendor.questInteraction();
    const answer = (id: string, label: unknown, run: () => unknown, quest?: any, primary = false): DialogueAnswer =>
      ({ id, label: String(label ?? ''), news: !!quest && this.vendor.questActionHasNotification(quest), primary, run: () => void run() });
    const single = (primary: boolean) => [answer(`quest:${interaction.kind}`, this.vendor.localizedInteraction(interaction, 'buttonText') || interaction.buttonText, () => this.vendor.chooseQuestInteraction(), interaction, primary)];
    switch (interaction?.kind) {
      case 'offer':
        return interaction.choices?.length
          ? interaction.choices.map((choice: any) => answer(`offer:${choice.id}`, this.vendor.localized(choice, 'text', choice.text), () => this.vendor.chooseQuestInteraction({ id: choice.id }), null, !!choice.acceptsQuest))
          : single(!!interaction.acceptsQuest);
      case 'active': return interaction.action === 'turn_in' ? single(true) : interaction.buttonText ? single(false) : [];
      case 'completed': return single(false);
    }
    const quests = (interaction?.actions ?? []).map((action: any, index: number) => answer(`action:${action.instanceId ?? action.questId ?? action.type ?? index}`,
      this.vendor.localized(action, 'buttonText', action.buttonText), () => this.vendor.chooseQuestInteraction(action), action,
      action.type === 'offer' || action.interaction?.action === 'turn_in'));
    // Brewing is a service: its button is in the panel, with the shop.
    const choices = (this.vendor.dialogue()?.choices ?? []).filter((choice: any) => choice.id !== 'alchemy' || !this.vendor.selectedNpc()?.types.includes('alchemy'));
    return [...quests, ...choices.map((choice: any) => answer(`choice:${choice.id}`, this.vendor.localized(choice, 'text', choice.text), () => this.vendor.chooseDialogue(choice.id)))];
  });
  /** There is another line after this one, brought by a click. No NPC has one yet: what goes on goes on by an answer. */
  readonly hasNext = signal(false);
  /** The player closed the box; the NPC and their shop stay in the panel. */
  readonly closed = signal(false);
  /** Who has the box open; '' when nobody. */
  readonly talkingTo = computed(() => { const npc: any = this.vendor.selectedNpc(); return npc && !this.closed() && !npc.types?.includes('mailbox') ? this.vendor.selectedNpcId() : ''; });
  readonly busy = computed(() => this.vendor.busy() || this.vendor.questBusy());
  readonly error = this.vendor.talkError;

  private timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    // From the first letter for every NPC chosen, also when two say the same.
    effect(() => { this.vendor.selectedNpcId(); this.vendor.talks(); this.text(); untracked(() => this.start()); }, { allowSignalWrites: true });
    // Only choosing an NPC opens it: what arrives after the player closed it does not.
    effect(() => { this.vendor.selectedNpcId(); this.vendor.talks(); untracked(() => this.closed.set(false)); }, { allowSignalWrites: true });
  }

  reveal(): void { this.stop(); this.shown.set(this.text().length); }
  close(): void { this.closed.set(true); }

  private start(): void {
    this.stop();
    this.shown.set(0);
    if (!this.text()) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { this.reveal(); return; }
    this.timer = setInterval(() => {
      this.shown.update((count) => count + 1);
      if (!this.typing()) this.stop();
    }, LETTER_MS);
  }
  private stop(): void { if (this.timer) clearInterval(this.timer); this.timer = null; }
}
