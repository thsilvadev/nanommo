import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CatalogService } from '../../core/catalog.service';
import { GameWindowsStore } from '../../core/game-windows.store';
import { LocaleService } from '../../core/locale.service';
import { QuestGuideStore, type TrackedObjective, type TrackedQuest } from '../../core/quest-guide.store';

const FOLDED_KEY = 'nanommo:quest-tracker:folded';
/** Quests listed before "and {n} more". */
const SHOWN = 3;

/** What to do next, left of the round buttons: the first weapon, then the quests under way. A click opens window Q. */
@Component({
  selector: 'app-quest-tracker', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (guide.firstWeapon() || guide.active().length) {
      <section [class.open]="!folded()" [attr.aria-label]="locale.t('Quests')" (pointerdown)="$event.stopPropagation()" (click)="$event.stopPropagation()">
        <button type="button" class="head" [attr.aria-expanded]="!folded()" (click)="fold()">
          {{locale.t('Quests')}}@if (anyReady()) { <i class="ready-dot" [attr.aria-label]="locale.t('Ready to hand in')"></i> }
          <b aria-hidden="true">{{folded() ? '+' : '–'}}</b>
        </button>
        @if (!folded()) {
          @if (guide.firstWeapon(); as goal) {
            <div class="goal">
              <strong>{{locale.t('Your first weapon')}}</strong>
              @if (goal.gold < goal.price) {
                <div class="bar" role="progressbar" [attr.aria-valuenow]="goal.gold" aria-valuemin="0" [attr.aria-valuemax]="goal.price"><i [style.width.%]="goal.gold / goal.price * 100"></i><span>{{say('{have} of {need} gold', goal.gold, goal.price)}}</span></div>
                @if (goal.gold + goal.partsWorth >= goal.price) {
                  <p>{{locale.t('The monster parts in your bag are worth enough! Sell them to Blacksmith Loren, in Sierra, and pick your weapon.')}}</p>
                } @else {
                  <p>{{locale.t('Hunt monsters and sell the parts they drop to Blacksmith Loren, in Sierra. Most parts are only good for selling.')}}</p>
                  @if (goal.partsWorth > 0) { <p class="worth">{{locale.t('The parts in your bag are worth {n} gold.').replace('{n}', locale.formatNumber(goal.partsWorth))}}</p> }
                }
              } @else {
                <p class="ready">{{locale.t('You have the gold! Blacksmith Loren, in Sierra, sells every kind of weapon. Pick yours.')}}</p>
              }
            </div>
          }
          @for (row of shown(); track row.id) {
            <button type="button" class="quest" [class.is-ready]="row.ready" (click)="windows.open('quests')">
              <strong>{{locale.localized(row.quest, 'title', row.quest.title)}}</strong>
              @if (row.ready) {
                <span class="ready">{{locale.t('All set! Go talk to {name}.').replace('{name}', npcName(row))}}</span>
              } @else {
                @for (objective of row.objectives; track objective.id) {
                  @for (line of objective.lines; track $index) {
                    <span class="line" [class.done]="line.have >= line.need">{{label(objective, line.itemId)}} <b>{{min(line.have, line.need)}}/{{line.need}}</b></span>
                  }
                }
              }
            </button>
          }
          @if (guide.active().length > limit) { <button type="button" class="more" (click)="windows.open('quests')">{{locale.t('and {n} more').replace('{n}', '' + (guide.active().length - limit))}}</button> }
        }
      </section>
    }`,
  styles: [`
    /* Against the round buttons (map-board.css, .map-buttons): one column of them, or two in a low window. */
    :host { position: absolute; right: 98px; top: 86px; z-index: 5; width: min(15rem, calc(100% - 9rem)); pointer-events: none; }
    section { display: grid; gap: 6px; padding: 6px 8px 8px; color: #e0cfae; font: .78rem/1.35 system-ui, sans-serif; pointer-events: auto; cursor: default; }
    section.open { background: #17100bd9; }
    /* No plate behind it: the letters carry their own shadow over the scenery. */
    section:not(.open) .head { text-shadow: 0 0 3px #000, 0 1px 3px #000, 0 0 6px #000; }
    button { width: 100%; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
    button:focus-visible { outline: 2px solid #ffd36a; outline-offset: 1px; }
    .head { display: flex; align-items: center; gap: 6px; min-height: 24px; padding: 0 2px; color: #e4c37c; font: bold 15px Georgia, serif; }
    .head b { display: grid; place-items: center; box-sizing: border-box; width: 20px; height: 20px; margin-left: auto; border: 1px solid #c79a55; border-radius: 3px; background: #17100bb3; font: bold 15px/1 system-ui, sans-serif; text-shadow: none; }
    .head:hover b { border-color: #ffdc79; color: #ffdc79; }
    .ready-dot { width: 8px; height: 8px; border-radius: 50%; background: #ffdc79; box-shadow: 0 0 6px #ffdc79; }
    .goal, .quest { display: grid; gap: 3px; padding: 6px 8px; border-left: 2px solid #a07c48; border-radius: 2px; background: #ffffff0a; }
    .quest:hover { background: #ffffff16; }
    .quest.is-ready { border-left-color: #ffdc79; }
    strong { color: #f3dfb4; }
    p { margin: 0; }
    .line { display: flex; justify-content: space-between; gap: 8px; }
    .line.done { color: #9ccb90; }
    .line b { white-space: nowrap; }
    .ready { color: #ffdc79; }
    .worth { color: #a99472; }
    .bar { position: relative; height: 16px; overflow: hidden; border-radius: 3px; background: #0b0805; text-align: center; }
    .bar i { position: absolute; inset: 0 auto 0 0; background: linear-gradient(#b8862f, #7d5718); }
    .bar span { position: relative; font-size: .7rem; line-height: 16px; color: #fff3d6; text-shadow: 0 1px 1px #000; }
    .more { color: #a99472; padding: 0 8px; }
    @media (max-height: 710px) { :host { right: 108px; } }
    @media (max-width: 899px) { :host { width: min(12rem, calc(100% - 8rem)); } .goal p { display: none; } .goal p.ready { display: block; } }
  `],
})
export class QuestTrackerComponent {
  protected readonly guide = inject(QuestGuideStore);
  protected readonly locale = inject(LocaleService);
  protected readonly windows = inject(GameWindowsStore);
  private readonly catalog = inject(CatalogService);
  protected readonly limit = SHOWN;
  protected readonly min = Math.min;
  protected readonly folded = signal(readFolded());
  /** What can be handed in first. */
  protected readonly shown = computed(() => [...this.guide.active()].sort((a, b) => Number(b.ready) - Number(a.ready)).slice(0, SHOWN));
  protected readonly anyReady = computed(() => this.guide.active().some(row => row.ready));

  protected fold(): void {
    this.folded.update(folded => !folded);
    try { localStorage.setItem(FOLDED_KEY, this.folded() ? '1' : '0'); } catch { /* Kept until the page closes. */ }
  }
  protected say(text: string, have: number, need: number): string {
    return this.locale.t(text).replace('{have}', this.locale.formatNumber(have)).replace('{need}', this.locale.formatNumber(need));
  }
  protected npcName(row: TrackedQuest): string { return this.locale.localized(row.quest, 'turnInNpcName', row.quest.turnInNpcName ?? ''); }
  protected label(objective: TrackedObjective, itemId?: string): string {
    if (itemId) return this.catalog.itemName(itemId);
    const raw = objective.raw;
    return raw.description || raw.descriptionLocales ? this.locale.localized(raw, 'description', raw.description) : this.locale.t(String(raw.type ?? 'objective').replace(/_/g, ' '));
  }
}

function readFolded(): boolean { try { return localStorage.getItem(FOLDED_KEY) === '1'; } catch { return false; } }
