// Source contract: every /admin handler is behind JWT + AdminGuard, the only writes are the access list, and the module is wired.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = path.join(__dirname, '../src');
const controller = fs.readFileSync(path.join(src, 'modules/admin/admin.controller.ts'), 'utf8');
assert.match(controller, /@Controller\('admin'\)\s*\n\s*@UseGuards\(AdminGuard\)/, 'class-level guard (it runs the JWT check itself, so failures are 404)');
assert.deepEqual(controller.match(/@(Post|Put|Patch|Delete)\([^)]*\)/g), ["@Post('allowlist')", "@Post('allowlist/remove')"], 'the only writes');
assert.match(controller, /@Get\('overview'\)/);
const appModule = fs.readFileSync(path.join(src, 'app.module.ts'), 'utf8');
assert.match(appModule, /AdminModule/);
const mod = fs.readFileSync(path.join(src, 'modules/admin/admin.module.ts'), 'utf8');
assert.match(mod, /AdminGuard/);
assert.match(mod, /GmAccessService/);
// Runtime: the compiled controller carries the guards as metadata.
require('@nestjs/core');
const { AdminController } = require('../dist/apps/api/src/modules/admin/admin.controller');
const { AdminGuard } = require('../dist/apps/api/src/modules/admin/admin.guard');
const guards = Reflect.getMetadata('__guards__', AdminController);
assert.deepEqual(guards, [AdminGuard]);
// Every AdminService dependency must be injectable: a type-only parameter (e.g. Pick<ConfigService>) compiles to
// Object and Nest refuses to boot without an @Inject token.
const { AdminService } = require('../dist/apps/api/src/modules/admin/admin.service');
const params = Reflect.getMetadata('design:paramtypes', AdminService);
const tokens = Reflect.getMetadata('self:paramtypes', AdminService) || [];
params.forEach((type, i) => {
  if (type === Object) assert.ok(tokens.some((t) => t.index === i), `AdminService param ${i} has no injection token`);
});
console.log('admin-controller-contract: ok');
