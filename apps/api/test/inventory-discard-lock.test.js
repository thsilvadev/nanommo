// Regression: POST /inventory/discard hung forever. runFutureCombatMutation holds the
// session advisory lock `character:<id>`; a nested PartyService.serialized waits on the same
// key from another pooled connection (pg_advisory_xact_lock) and never returns.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = (rel) => fs.readFileSync(path.join(__dirname, '../src/modules', rel), 'utf8');
const controller = src('inventory/inventory.controller.ts');
const service = src('inventory/inventory.service.ts');

const handler = controller.slice(controller.indexOf("@Post('discard')"), controller.indexOf("@Put('sort')"));
assert.ok(handler.includes('runFutureCombatMutation'), 'discard invalidates future combat');
assert.ok(!/\.serialized\s*\(/.test(handler.replace(/\/\/.*$/gm, '')), 'discard must not nest party.serialized inside the queue lock');

const discard = service.slice(service.indexOf('async discardStack('), service.indexOf('async sortInventory('));
assert.ok(discard.includes('active_battle_participants'), 'discard still refuses during a shared battle');
assert.ok(!/\.serialized\s*\(/.test(discard), 'discardStack must not take the party lock');

console.log('inventory-discard-lock: discard runs under the queue lock only, shared-battle guard kept');
