import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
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
    return namesPattern([...this.catalog.mapList().map((map: any) => String(map.name ?? '')), ...this.catalog.items().flatMap((item) => [item.name, this.catalog.itemName(item.id)])]);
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
    const injector = inject(Injector);
    // Once the letters are on the page.
    effect(() => { this.speech.text(); this.speech.shown(); afterNextRender(() => this.follow(), { injector }); });
    // With the box closed the panel says what went wrong.
    effect(() => { const open = !this.speech.closed(); untracked(() => this.vendor.talkOnScreen.set(open)); }, { allowSignalWrites: true });
    // Before the chat, which takes Enter for its own field.
    const key = (event: KeyboardEvent) => this.onKey(event), pointer = () => { this.focusByPointer = true; };
    document.addEventListener('keydown', key, true); document.addEventListener('pointerdown', pointer, true);
    inject(DestroyRef).onDestroy(() => { this.vendor.talkOnScreen.set(false); document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', pointer, true); });
  }

  /** A long line on a low screen scrolls along with the letters; completed at once, it stays where the player was reading. */
  private follow(): void {
    const line = this.line()?.nativeElement;
    if (!line) return;
    if (!this.speech.shown()) line.scrollTop = 0;
    if (!this.speech.typing() || line.scrollHeight <= line.clientHeight) return;
    const said = Array.from(line.querySelectorAll<HTMLElement>('.said')).filter((part) => part.textContent).at(-1), end = said?.getClientRects();
    if (end?.length) line.scrollTop += Math.max(0, end[end.length - 1].bottom - line.getBoundingClientRect().bottom);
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
    if (!this.npc() || (event.target instanceof Element && event.target.closest('input, summary, .game-window, [popover]'))) return false;
    // Not taken from the menus that also close with it; an open list or menu closes first, alone.
    if (event.key === 'Escape') { if (!document.querySelector(':popover-open, .settings-menu, .item-action-menu')) this.speech.close(); return false; }
    if (this.speech.closed()) return false;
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
