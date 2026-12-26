import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CatalogService } from '../core/catalog.service';
import { LocaleService } from '../core/locale.service';
import { TooltipPositionDirective } from '../features/play/tooltip-position.directive';
import { ItemTooltipComponent } from './item-tooltip.component';

@Component({ standalone: true, imports: [ItemTooltipComponent, TooltipPositionDirective], template: `
  <div class="anchor"><app-item-tooltip class="item-tooltip" [itemId]="id()" [instanceData]="data()" /></div>` })
class Host { readonly id = signal('sword'); readonly data = signal<any>(null); }

const essence = (id: string, name: string, more: object) => ({ id, name, type: 'essence', essence: { monsterId: 'mon', slot: 'weapon', ...more } });

describe('item card', () => {
  const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  function render(id: string, data: any = null) {
    TestBed.configureTestingModule({ imports: [Host] });
    TestBed.inject(LocaleService).locale.set('pt-BR');
    const catalog = TestBed.inject(CatalogService);
    catalog.items.set([
      { id: 'sword', name: 'Great Blade', type: 'equipment', slot: 'mainHand', weaponType: 'greatsword', twoHanded: true, tier: 2, levelReq: 18, strReq: 30, fixedStats: { atk: 28 }, description: 'A reinforced sword for adventurers.' },
      essence('essence_wolf', 'Dire Wolf Essence', { skill: { id: 'essence_enraged_strike', level: 1 } }),
      essence('essence_crocodile', 'Mudflat Crocodile Essence', { stats: { atk: 20, attackSpeed: -10 } }),
    ] as any);
    catalog.skills.set([{ id: 'essence_enraged_strike', name: 'Enraged Strike', kind: 'active', category: 'essence', maxRank: 3, spCost: 30, baseCastTicks: 8, oncePerBattle: true, descriptionPt: 'Um golpe devastador.', effect: { type: 'physical_damage', atkMultiplierByRank: [3, 3.5, 4] } }]);
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.id.set(id); fixture.componentInstance.data.set(data);
    fixture.detectChanges();
    const all = (selector: string) => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll(selector));
    const open = async (x: number, y: number) => {
      all('.anchor')[0].dispatchEvent(new PointerEvent('pointerenter', { clientX: x, clientY: y })); await frame();
      const floating = document.querySelector<HTMLElement>('body > .nm-floating-tooltip')!;
      return { floating, cards: Array.from(floating.querySelectorAll('.nm-item-card')).map(card => card.getBoundingClientRect()) };
    };
    return { fixture, all, open };
  }
  const words = (elements: HTMLElement[]) => elements.map(element => element.textContent!.replace(/\s+/g, ' ').trim());

  it('shows the skill of an essence once, at its level, with the icons of the skill tooltips', () => {
    const { all } = render('essence_wolf');
    expect(words(all('.card-meta span'))).toEqual(['Essência', 'Arma T2+']);
    expect(words(all('.card-skill-name > *'))).toEqual(['Enraged Strike', 'Nv. 1']);
    expect(words(all('.card-skill .skill-card-description'))).toEqual(['Um golpe devastador.']);
    expect(all('.skill-metric app-metric-icon').length).toBe(4);
    expect(words(all('.skill-metric')).join(' | ')).toBe('SP30 | RecargaUma vez por luta | Conjuração base4 s | Alcance1');
    expect(all('.skill-card-icon')[0].getAttribute('src')).toBe('/assets/ui/skill-icons/essence_enraged_strike.svg');
    expect(all('app-item-tooltip')[0].textContent).not.toMatch(/de 3|\/ 3/);
  });
  it('shows gear without its catalogue description, and one card more for each essence in it', () => {
    const { all } = render('sword', { essences: ['essence_wolf', 'essence_crocodile'] });
    expect(all('.nm-item-card').length).toBe(3);
    expect(words(all('.nm-item-card strong'))).toEqual(['Great Blade', 'Dire Wolf Essence', 'Mudflat Crocodile Essence']);
    expect(words(all('.card-sockets li'))).toEqual(['Dire Wolf Essence', 'Mudflat Crocodile Essence']);
    expect(all('app-item-tooltip')[0].textContent).not.toContain('adventurers');
  });
  it('compares with what is worn in the language of the game', () => {
    const { all, fixture } = render('sword');
    const catalog = TestBed.inject(CatalogService);
    catalog.items.update(items => [...items, { id: 'old', name: 'Old', type: 'equipment', slot: 'mainHand', weaponType: 'sword', fixedStats: { atk: 11 } } as any]);
    catalog.setEquippedEquipment([{ slot: 'mainHand', itemId: 'old' }]); fixture.detectChanges();
    expect(words(all('.card-comparison > *'))).toEqual(['Comparado com o que você usa', 'Ataque+17']);
  });
  it('ignores an essence the catalogue does not know', () => {
    const { all } = render('sword', { essences: ['essence_gone'] });
    expect(all('.nm-item-card').length).toBe(1);
    expect(all('app-item-tooltip')[0].textContent).not.toContain('essence_gone');
  });

  describe('gear and essence side by side', () => {
    const worn = { essences: ['essence_wolf', 'essence_crocodile'] };
    const viewport = (width: number, height: number) => {
      spyOnProperty(document.documentElement, 'clientWidth').and.returnValue(width);
      spyOnProperty(document.documentElement, 'clientHeight').and.returnValue(height);
    };
    it('opens to the right of the cursor, the gear first', async () => {
      const { open, fixture } = render('sword', worn); viewport(1600, 900);
      const { cards: [gear, wolf, crocodile] } = await open(200, 800);
      expect(gear.left).toBeCloseTo(214, 0); expect(wolf.left).toBeGreaterThanOrEqual(gear.right); expect(crocodile.left).toBe(wolf.left);
      expect(crocodile.top).toBeGreaterThanOrEqual(wolf.bottom); expect(gear.bottom).toBeLessThanOrEqual(800);
      fixture.destroy();
    });
    it('opens to the left at the right edge, the gear still next to the cursor', async () => {
      const { open, fixture } = render('sword', worn); viewport(1600, 900);
      const { cards: [gear, wolf] } = await open(1580, 800);
      expect(gear.right).toBeCloseTo(1566, 0); expect(wolf.right).toBeLessThanOrEqual(gear.left); expect(wolf.left).toBeGreaterThanOrEqual(10);
      fixture.destroy();
    });
    it('stacks the cards, and lets them scroll, where two do not fit', async () => {
      const { open, fixture } = render('sword', worn); viewport(390, 360);
      const { cards: [gear, wolf], floating } = await open(200, 250), box = floating.getBoundingClientRect();
      expect(wolf.left).toBe(gear.left); expect(wolf.top).toBeGreaterThanOrEqual(gear.bottom);
      expect(box.left).toBeGreaterThanOrEqual(10); expect(box.right).toBeLessThanOrEqual(380);
      expect(floating.classList.contains('tip-scroll')).toBeTrue();
      fixture.destroy();
    });
  });
});
