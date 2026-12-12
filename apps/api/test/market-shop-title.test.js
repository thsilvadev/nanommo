const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { normalizeShopTitle, SHOP_TITLE_MAX_LENGTH } = require('../dist/apps/api/src/modules/market/shop-title');

assert.equal(SHOP_TITLE_MAX_LENGTH, 40);
assert.equal(normalizeShopTitle('   '), null, 'whitespace-only clears the title');
assert.equal(normalizeShopTitle(''), null);
assert.equal(normalizeShopTitle(null), null);
assert.equal(normalizeShopTitle(undefined), null);
assert.equal(normalizeShopTitle('  ok  '), 'ok');
assert.equal(normalizeShopTitle('  Poções   do  Zé '), 'Poções do Zé');
assert.throws(() => normalizeShopTitle('x'.repeat(41)), /SHOP_TITLE_TOO_LONG/);
assert.equal(normalizeShopTitle('x'.repeat(40)).length, 40);
assert.equal(normalizeShopTitle(`  ${'x'.repeat(40)}  `).length, 40, 'the limit applies after trim');
assert.throws(() => normalizeShopTitle('a\nb'), /SHOP_TITLE_INVALID/);
assert.throws(() => normalizeShopTitle('a\rb'), /SHOP_TITLE_INVALID/);
assert.throws(() => normalizeShopTitle(42), /SHOP_TITLE_INVALID/);
assert.throws(() => normalizeShopTitle({}), /SHOP_TITLE_INVALID/);
assert.throws(() => normalizeShopTitle('Loja da merda'), /PROHIBITED_SHOP_TITLE/);
assert.throws(() => normalizeShopTitle('PORRA barata'), /PROHIBITED_SHOP_TITLE/);
// Same filter as chat (spec §4), not the substring name filter: harmless words that contain a term pass.
for (const ok of ['Computador barato', 'Reputação garantida', 'Disputa de preços', 'Shitake fresco', 'Retardante de fogo']) {
  assert.equal(normalizeShopTitle(ok), ok, `${ok} is a valid shop title`);
}
assert.match(fs.readFileSync(path.join(__dirname, '..', 'src/modules/market/shop-title.ts'), 'utf8'), /containsProhibitedLanguage\(title\)/);
try { normalizeShopTitle('a\nb'); } catch (error) { assert.equal(error.getStatus(), 400, 'refusals are HTTP 400'); }

const src = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const controller = src('src/modules/market/market.controller.ts');
assert.match(controller, /@Put\('shop-title'\)\s*async setShopTitle\([^)]*@Request\(\) req[^)]*@Body\(\) body: ShopTitleDto/s);
assert.match(controller, /setShopTitle\(await this\.resolveCharacterId\(req\), body\??\.title\)/);
assert.match(controller, /@Get\('shop-title'\)\s*async getShopTitle\(@Request\(\) req: any\)[\s\S]*?getShopTitle\(await this\.resolveCharacterId\(req\)\)/);
const dto = src('src/modules/market/dto/shop-title.dto.ts');
assert.match(dto, /@IsOptional\(\)\s*@IsString\(\)\s*@MaxLength\(200\)\s*title\?: string \| null/);
const service = src('src/modules/market/market.service.ts');
assert.match(service, /async setShopTitle\(characterId: string, raw: unknown\)[\s\S]*?normalizeShopTitle\(raw\)[\s\S]*?update\(\{ id: characterId \}, \{ shopTitle[\s\S]*?refreshTownEntry\(characterId/);
assert.match(src('src/modules/market/market.module.ts'), /PresenceModule/);

(async () => {
  const { MarketService } = require('../dist/apps/api/src/modules/market/market.service');
  let where = null;
  const orderRepo = { find: async (options) => { where = options.where; return []; } };
  const market = new MarketService(orderRepo, null, null, null, { getItemById: () => null }, null, null, null, null, null, null, null);
  await assert.rejects(() => market.searchListings({ sellerCharacterId: 'not-a-uuid' }), (error) => error.getStatus?.() === 400);
  await market.searchListings({ sellerCharacterId: '0b6f2d2e-6a0b-4d6e-9a7e-1f2a3b4c5d6e' });
  assert.equal(where.characterId, '0b6f2d2e-6a0b-4d6e-9a7e-1f2a3b4c5d6e', 'seller filter reaches the query');
  await market.searchListings({});
  assert.equal(where.characterId, undefined, 'no seller filter by default');
  assert.match(controller, /@Get\('listings'\)[\s\S]*?sellerCharacterId\?: string[\s\S]*?searchListings\(query\)/);
  console.log('market-shop-title: seller filter validated');
})().catch((error) => { console.error(error); process.exit(1); });

console.log('market-shop-title: passed normalisation, limits, language filter and endpoint contract');
