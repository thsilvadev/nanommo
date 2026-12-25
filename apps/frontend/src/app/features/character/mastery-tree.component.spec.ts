import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { CatalogService } from '../../core/catalog.service';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { ProgressionStore } from '../../core/progression.store';
import { MasteryWindowComponent } from './mastery-window.component';

const skill = (id: string, name: string, maxRank: number, parent?: string, rank = 0) =>
  ({ id, name, kind: 'active', category: 'dagger', maxRank, description: name + ' text', prerequisite: parent ? { skillId: parent, rank } : null });
const SKILLS = [
  skill('double_strike', 'Double Strike', 5), skill('blinkstrike', 'Blinkstrike', 5, 'double_strike', 5),
  skill('shadow_step', 'Shadow Step', 5, 'blinkstrike', 3), skill('venom_blade', 'Venom Blade', 5, 'shadow_step', 3),
  skill('steal', 'Steal', 4, 'blinkstrike', 3), skill('throatchaser', 'Throatchaser', 3, 'steal', 3), skill('sand_in_the_eyes', 'Sand in the Eyes', 3, 'steal', 3),
];

/** Two gates on one skill, as Dispel and Madness have. */
describe('Mastery tree with a double gate', () => {
  it('asks for both ranks, says both and draws a line for each', async () => {
    const rod = (id: string, name: string, extra: object = {}) => ({ id, name, kind: 'active', category: 'rod', maxRank: 5, description: name + ' text', prerequisite: null, ...extra });
    const skills = [rod('light_of_heaven', 'Light of Heaven'), rod('wisp_flow', 'Light Wisp', { prerequisite: { skillId: 'light_of_heaven', rank: 1 } }),
      rod('dispel', 'Dispel', { prerequisite: { skillId: 'wisp_flow', rank: 3 }, alsoRequires: [{ skillId: 'light_of_heaven', rank: 5 }] })];
    const api = { get: () => of([{ weaponType: 'rod', level: 20, xp: 37_987, spentSkillPoints: 7, skillRanks: { light_of_heaven: 4, wisp_flow: 3 } }]), post: () => of({}) };
    TestBed.configureTestingModule({ providers: [
      { provide: ApiService, useValue: api }, { provide: CharacterStore, useValue: { character: signal<any>({ id: 'hero' }) } },
      { provide: CatalogService, useValue: { items: signal([]), skills: signal(skills), itemName: (id: string) => id } },
    ] });
    TestBed.inject(LocaleService).setLocale('en-US');
    const f = TestBed.createComponent(MasteryWindowComponent), el: HTMLElement = f.nativeElement;
    f.componentInstance.selectWeapon('rod');
    const settle = async () => { for (let i = 0; i < 4; i++) { f.detectChanges(); await Promise.resolve(); } f.detectChanges(); };
    await settle();
    const dispel = () => el.querySelector('[data-skill="dispel"]')!, press = (id: string) => el.querySelector<HTMLButtonElement>(`[data-skill="${id}"] button`)!.click();
    const lit = () => Array.from(el.querySelectorAll('path[data-to="dispel"]')).filter((p) => p.classList.contains('lit')).map((p) => p.getAttribute('data-from'));
    expect(dispel().classList).toContain('locked');
    expect(lit()).toEqual(['wisp_flow']);
    expect(dispel().querySelector('.about')!.textContent).toBe('Dispel text Requires Light Wisp · Rank 3 Requires Light of Heaven · Rank 5');
    press('dispel'); await settle();
    expect(dispel().classList).not.toContain('pending');
    press('light_of_heaven'); await settle();
    expect(dispel().classList).not.toContain('locked');
    expect(lit().sort()).toEqual(['light_of_heaven', 'wisp_flow']);
    press('dispel'); await settle();
    expect(dispel().classList).toContain('pending');
    f.destroy(); localStorage.removeItem('nanommo.mastery.weapon.hero');
  });
});

describe('Mastery tree', () => {
  let f: ComponentFixture<MasteryWindowComponent>, progression: ProgressionStore;
  const settle = async () => { for (let i = 0; i < 4; i++) { f.detectChanges(); await Promise.resolve(); } f.detectChanges(); };
  const q = <T extends Element = HTMLElement>(selector: string) => f.nativeElement.querySelector(selector) as T;
  const button = (id: string) => q<HTMLButtonElement>(`[data-skill="${id}"] button`);
  const node = (id: string) => q(`[data-skill="${id}"]`);
  const center = (element: Element) => { const r = element.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  const ranks = () => progression.masteryDraft()['dagger'] ?? {};
  const frame = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  const card = async () => {
    await settle(); await frame();
    return Array.from(document.querySelectorAll<HTMLElement>('.nm-floating-tooltip')).find((e) => e.style.display !== 'none' && e.style.visibility === 'visible') ?? null;
  };
  const tap = async (id: string) => { button(id).dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true })); button(id).click(); await settle(); };

  beforeEach(async () => {
    localStorage.removeItem('nanommo.mastery.weapon.hero');
    const api = { get: () => of([{ weaponType: 'dagger', level: 20, xp: 37_987, spentSkillPoints: 13, skillRanks: { double_strike: 5, blinkstrike: 3, steal: 4, throatchaser: 1 } }]), post: () => of({}) };
    TestBed.configureTestingModule({ providers: [
      { provide: ApiService, useValue: api },
      { provide: CharacterStore, useValue: { character: signal<any>({ id: 'hero' }) } },
      { provide: CatalogService, useValue: { items: signal([]), skills: signal(SKILLS), itemName: (id: string) => id } },
    ] });
    TestBed.inject(LocaleService).setLocale('en-US');
    progression = TestBed.inject(ProgressionStore);
    f = TestBed.createComponent(MasteryWindowComponent);
    document.body.appendChild(f.nativeElement);
    f.componentInstance.selectWeapon('dagger');
    await settle();
  });
  afterEach(() => { f.nativeElement.remove(); f.destroy(); localStorage.removeItem('nanommo.mastery.weapon.hero'); });

  it('shows only the icon; name and rank are in the aria-label and the tooltip', () => {
    for (const s of SKILLS) {
      expect(button(s.id).textContent!.trim()).toBe('');
      expect(button(s.id).querySelector('img')!.getAttribute('src')).toBe(`/assets/ui/skill-icons/${s.id}.svg`);
      expect(getComputedStyle(button(s.id)).borderTopWidth).toBe('0px');
    }
    expect(button('steal').getAttribute('aria-label')).toBe('Steal, Rank 4 / 4');
    expect(node('shadow_step').querySelector('.item-tooltip')!.textContent).toContain('Shadow Step');
    expect(node('shadow_step').querySelector('.item-tooltip footer')!.textContent).toContain('Blinkstrike');
  });

  it('centres the first skill at the top and hangs the branches around it', () => {
    const tree = center(q('.tree'));
    expect(center(button('double_strike')).x).toBeCloseTo(tree.x, 0);
    expect(center(button('blinkstrike')).x).toBeCloseTo(tree.x, 0);
    expect(center(button('blinkstrike')).y).toBeGreaterThan(center(button('double_strike')).y);
    expect(tree.x - center(button('shadow_step')).x).toBeCloseTo(center(button('steal')).x - tree.x, 0);
    expect(center(button('shadow_step')).y).toBeCloseTo(center(button('steal')).y, 0);
    expect(button('steal').querySelector('img')!.getBoundingClientRect().width).toBe(window.innerWidth < 600 ? 40 : 48);
  });

  it('draws the lines in one SVG behind the icons and lights the ones already met', () => {
    expect(f.nativeElement.querySelectorAll('.tree svg.lines').length).toBe(1);
    const line = (to: string) => q<SVGPathElement>(`path[data-to="${to}"]`);
    expect(f.nativeElement.querySelectorAll('svg.lines path').length).toBe(SKILLS.length - 1);
    for (const to of ['blinkstrike', 'shadow_step', 'steal', 'throatchaser', 'sand_in_the_eyes']) expect(line(to).classList).withContext(to).toContain('lit');
    expect(line('venom_blade').classList).not.toContain('lit');
  });

  it('reads the state from the icon, and a click drafts a point', async () => {
    expect(node('venom_blade').classList).toContain('locked');
    expect(node('shadow_step').classList).toContain('unlearned');
    expect(node('shadow_step').classList).not.toContain('locked');
    expect(node('blinkstrike').classList).not.toContain('unlearned');
    expect(node('steal').classList).toContain('maxed');
    button('shadow_step').click(); await settle();
    expect(ranks()['shadow_step']).toBe(1);
    expect(node('shadow_step').classList).toContain('pending');
    expect(q('.points').textContent).toContain('6 points');
    expect(q('.actions .apply')).not.toBeNull();
    expect(q('h3 small').textContent).toContain('Max level');
    expect(q<HTMLElement>('.bar i').style.width).toBe('100%');
  });

  it('by keyboard, focus opens the tooltip and Enter adds; the button is described', async () => {
    button('shadow_step').focus(); // what Tab does
    expect((await card())!.textContent).toContain('Shadow Step');
    button('shadow_step').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    button('shadow_step').click(); // what Enter does on a button
    await settle();
    expect(ranks()['shadow_step']).toBe(1);
    const about = document.getElementById(button('shadow_step').getAttribute('aria-describedby')!)!.textContent;
    expect(about).toContain('Shadow Step text');
    expect(about).toContain('Requires Blinkstrike · Rank 3');
  });

  it('on touch the first tap opens the tooltip and the second adds the point', async () => {
    await tap('shadow_step');
    expect(ranks()['shadow_step']).toBeUndefined();
    expect(document.activeElement).toBe(button('shadow_step'));
    const shown = (await card())!;
    expect(shown.textContent).toContain('Shadow Step');
    const box = shown.getBoundingClientRect(), icon = button('shadow_step').getBoundingClientRect();
    expect(box.top >= icon.bottom || box.bottom <= icon.top).withContext('the card leaves the icon free').toBeTrue();
    const open = (await card())!;
    open.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'touch' }));
    expect(open.style.display).withContext('lifting the finger off the card keeps it').not.toBe('none');
    open.click();
    expect(open.style.display).withContext('a tap on it closes it').toBe('none');
    await tap('shadow_step');
    expect(ranks()['shadow_step']).toBe(1);
    await tap('sand_in_the_eyes');
    expect(ranks()['sand_in_the_eyes']).toBeUndefined();
    await tap('shadow_step');
    expect(ranks()['shadow_step']).withContext('another node was tapped in between').toBe(1);
  });
});
