import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { GambitEditorComponent } from './gambit-editor.component';
import { ApiService } from '../../core/api.service';
import { CharacterStore, InventoryStore } from '../../core/game.store';
import { CatalogService } from '../../core/catalog.service';
import { CombatActionsStore } from '../../core/combat-actions.store';
import { LocaleService } from '../../core/locale.service';
import { PartyStore } from '../../core/party.store';
import { BrowserNotificationsService } from '../../core/browser-notifications.service';

/** Editor-added lines are saved without an id: the server's id must stick, or every save mints a new one. */
describe('Gambit editor line ids', () => {
  const attack = (extra: any = {}) => ({ priority: 1, enabled: true, conditions: [{ id: 'self_hp', params: { comparator: 'gt', unit: 'value', value: 0 } }], action: { id: 'attack' }, ...extra });
  let serverPages: any[];
  let puts: any[];
  let putResponse: (body: any) => any;

  async function setup() {
    puts = [];
    serverPages = [{ id: 'page', title: 'Page', lines: [attack({ id: 'old1' })] }];
    const api = {
      get: (url: string) => of(url === '/gambits' ? JSON.parse(JSON.stringify(serverPages)) : []),
      put: (url: string, body: any) => ({ toPromise: async () => { puts.push({ url, body: JSON.parse(JSON.stringify(body)) }); return putResponse(body); } }),
    };
    await TestBed.configureTestingModule({ imports: [GambitEditorComponent], providers: [
      { provide: ApiService, useValue: api },
      { provide: CharacterStore, useValue: { character: () => ({ activeGambitPageId: 'page' }) } },
      { provide: InventoryStore, useValue: { load: async () => {}, equipment: () => [] } },
      { provide: CatalogService, useValue: { load: async () => {}, gambits: () => ({ conditions: [{ id: 'self_hp', scope: 'Self', params: [] }], actions: [{ id: 'attack', params: [] }] }), items: () => [], item: () => null, skills: () => [{ id: 'heal', name: 'Healing', category: 'rod', kind: 'active', target: 'self' }] } },
      { provide: CombatActionsStore, useValue: { feedback: () => [], serverActions: () => [], page: () => null, busy: () => false, run: (_k: string, _t: any, fn: (id: string) => Promise<any>) => fn('req-' + puts.length) } },
      { provide: PartyStore, useValue: { actions: () => [] } },
      { provide: BrowserNotificationsService, useValue: { hasAcknowledged: () => true, acknowledge: async () => {} } },
    ] }).compileComponents();
    const f = TestBed.createComponent(GambitEditorComponent);
    await f.whenStable(); f.detectChanges(); await f.whenStable();
    return f.componentInstance;
  }

  /** What the solo endpoint answers: the saved page, every line with an id. */
  const savedPage = (body: any) => {
    const lines = body.lines.map((line: any, i: number) => ({ ...line, id: line.id ?? 'new' + (puts.length * 10 + i) }));
    serverPages = [{ id: 'page', title: body.title, lines }];
    return serverPages[0];
  };

  it('adopts the ids the server returned, so a later save keeps them', async () => {
    putResponse = savedPage;
    const editor = await setup();
    editor.addLine();
    await editor.save();
    const id = editor.page()!.lines[1].id;
    expect(id).withContext('id from the server').toBe('new11');
    expect(editor.pageDirty('page')).withContext('adopting ids is not an edit').toBeFalse();
    editor.setEnabled(editor.page()!.lines[0], false);
    await editor.save();
    expect(puts[1].body.lines.map((l: any) => l.id)).toEqual(['old1', 'new11']);
  });

  it('reloads the page when an applied save answers without lines (party)', async () => {
    putResponse = (body: any) => { savedPage(body); return { intent: { id: 'i1', status: 'applied' } }; };
    const editor = await setup();
    editor.addLine();
    await editor.save();
    expect(editor.page()!.lines.map(l => l.id)).toEqual(['old1', 'new11']);
    expect(editor.pageDirty('page')).toBeFalse();
  });

  it('keeps edits made while the save was in flight (ids come with the next save)', async () => {
    let edit = () => {};
    putResponse = (body: any) => { const page = savedPage(body); edit(); return page; };
    const editor = await setup();
    editor.addLine();
    edit = () => editor.updateTitle(editor.page()!, 'Renamed');
    await editor.save();
    expect(editor.page()!.title).toBe('Renamed');
    expect(editor.pageDirty('page')).toBeTrue();
  });

  it('shows the rank warning in English, and in the same Portuguese as before in pt', async () => {
    putResponse = savedPage;
    const editor = await setup();
    const locale = TestBed.inject(LocaleService);
    const line: any = attack({ action: { id: 'use_skill', params: { skillId: 'heal', skillRank: 2 } } });
    locale.locale.set('en-US');
    expect(editor.lineWarning(line)).toBe('The selected rank of this skill has not been learned. The Gambit is skipped until it is available.');
    locale.locale.set('pt-BR');
    expect(editor.lineWarning(line)).toBe('O nível selecionado desta skill não foi aprendido. O Gambit será ignorado até que ele esteja disponível.');
    locale.locale.set('en-US');
  });
});
