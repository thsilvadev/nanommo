import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { CatalogService } from '../../../core/catalog.service';
import { LocaleService } from '../../../core/locale.service';
import { VendorStore } from '../../../core/vendor.store';
import { isHotkeyPress } from '../../../shared/typing-target';
import { DialogueAnswer, NpcSpeechStore } from './npc-speech.store';
import { namesPattern, speechParts } from './speech-parts';

/**
 * The conversation with the chosen NPC, at the bottom of the town: what they say, letter by letter, and the answers beside
 * it. The shop and the services stay in the side panel.
 */
@Component({
  selector: 'app-npc-dialogue', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './npc-dialogue.component.html', styleUrl: './npc-dialogue.component.css',
  host: { '[style.--dialogue-bottom.px]': 'bottomInset()', '(pointerdown)': '$event.stopPropagation()', '(wheel)': '$event.stopPropagation()' },
})
export class NpcDialogueComponent {
  /** What the chat covers of the canvas. */
  readonly bottomInset = input(0);
  protected readonly speech = inject(NpcSpeechStore);
  protected readonly locale = inject(LocaleService);
  private readonly vendor = inject(VendorStore);
  private readonly catalog = inject(CatalogService);
  protected readonly npc = this.vendor.selectedNpc;
  protected readonly name = computed(() => String(this.vendor.localized(this.npc(), 'name', this.npc()?.name)));
  private readonly names = computed(() => {
    this.locale.locale();
    return namesPattern([...this.catalog.mapList().map((map: any) => String(map.name ?? '')), ...this.catalog.items().map((item) => this.catalog.itemName(item.id))]);
  });
  protected readonly parts = computed(() => speechParts(this.speech.text(), this.speech.shown(), this.names()));
  /** The answer Enter picks. */
  protected readonly current = signal(0);
  private readonly line = viewChild<ElementRef<HTMLElement>>('line');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private focusByPointer = false;

  constructor() {
    const ids = computed(() => this.speech.answers().map((answer) => answer.id).join(' '));
    effect(() => { ids(); untracked(() => this.current.set(0)); }, { allowSignalWrites: true });
    // A long line on a low screen scrolls along with the letters.
    effect(() => {
      this.speech.shown();
      const line = this.line()?.nativeElement;
      if (!line || line.scrollHeight <= line.clientHeight) return;
      const said = Array.from(line.querySelectorAll<HTMLElement>('.said')).filter((part) => part.textContent).at(-1);
      const end = said?.getClientRects();
      if (end?.length) line.scrollTop += Math.max(0, end[end.length - 1].bottom - line.getBoundingClientRect().bottom);
    });
    // Before the chat, which takes Enter for its own field.
    const key = (event: KeyboardEvent) => this.onKey(event), pointer = () => { this.focusByPointer = true; };
    document.addEventListener('keydown', key, true); document.addEventListener('pointerdown', pointer, true);
    inject(DestroyRef).onDestroy(() => { document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', pointer, true); });
  }

  protected choose(answer: DialogueAnswer | undefined): void {
    if (answer && !this.speech.typing() && !this.speech.busy()) answer.run();
  }

  private onKey(event: KeyboardEvent): void {
    if (event.key === 'Tab') this.focusByPointer = false;
    if (event.shiftKey || !isHotkeyPress(event)) return;
    if (!this.handles(event)) return;
    event.preventDefault(); event.stopPropagation();
  }

  private handles(event: KeyboardEvent): boolean {
    // Not taken from the menus that also close with it; an open list closes first, alone.
    if (event.key === 'Escape') { if (!document.querySelector(':popover-open')) this.speech.end(); return false; }
    const answers = this.speech.answers(), step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step) {
      if (!answers.length) return false;
      this.current.update((index) => (index + step + answers.length) % answers.length);
      const buttons = this.host.querySelectorAll<HTMLElement>('.answers button');
      if (this.host.contains(document.activeElement)) buttons[this.current()]?.focus();
      return true;
    }
    if (event.key !== 'Enter' && event.key !== ' ') return false;
    // A button reached with Tab keeps its key; one merely clicked before does not.
    if (!this.focusByPointer && event.target instanceof Element && event.target.closest('button, a, [tabindex]')) return false;
    if (this.speech.typing()) { this.speech.reveal(); return true; }
    if (event.key === ' ' || !answers.length) return false;
    this.choose(answers[this.current()]);
    return true;
  }
}
