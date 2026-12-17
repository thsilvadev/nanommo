const assert = require('assert');
const fs = require('fs');
const path = require('path');

const src = (p) => fs.readFileSync(path.join(__dirname, '../src', p), 'utf8');
const controller = src('modules/payments/payments.controller.ts');
const moduleSrc = src('modules/payments/payments.module.ts');
const appModule = src('app.module.ts');

assert.match(controller, /@Controller\('payments'\)/);

// Splits the class body into one chunk per route: decorators + handler up to the next route decorator.
function routeChunk(method, routePath) {
  const re = new RegExp(`@${method}\\('${routePath.replace(/[/:]/g, (c) => `\\${c}`)}'\\)`);
  const m = re.exec(controller);
  assert.ok(m, `missing @${method}('${routePath}')`);
  const before = controller.slice(0, m.index);
  const start = Math.max(before.lastIndexOf('}\n'), before.lastIndexOf('{\n')) + 2;
  const rest = controller.slice(m.index + m[0].length);
  const next = rest.search(/\n\s*@(Get|Post|Put|Patch|Delete)\(/);
  return controller.slice(start, m.index + m[0].length + (next < 0 ? rest.length : next));
}

const webhook = routeChunk('Post', 'mercadopago/webhook');
assert.match(webhook, /@SkipThrottle\(\)/, 'webhook must skip the per-IP throttler');
assert.match(webhook, /@HttpCode\(204\)/);
assert.doesNotMatch(webhook, /AuthGuard/, 'webhook must not require a JWT');
assert.match(webhook, /verifyMercadoPagoSignature/);
assert.match(webhook, /MERCADOPAGO_WEBHOOK_SECRET/);
assert.match(webhook, /UnauthorizedException/);

for (const [method, route] of [['Get', 'pix/config'], ['Post', 'pix'], ['Get', 'pix/:id']]) {
  const chunk = routeChunk(method, route);
  assert.match(chunk, /@UseGuards\(AuthGuard\('jwt'\)\)/, `${method} ${route} must require a JWT`);
  assert.doesNotMatch(chunk, /AllowWithoutAppearance/, `${method} ${route} keeps the appearance interceptor`);
  if (route !== 'pix/config') assert.match(chunk, /\(req\.user as any\)\.userId/, `${method} ${route} must read req.user.userId`);
}

assert.match(appModule, /import \{ PaymentsModule \} from '\.\/modules\/payments\/payments\.module'/);
assert.match(appModule, /\n\s+PaymentsModule,\n/);

assert.match(moduleSrc, /provide: MERCADOPAGO_CLIENT/);
assert.match(moduleSrc, /useFactory/);
assert.match(moduleSrc, /MERCADOPAGO_ACCESS_TOKEN/);
assert.match(moduleSrc, /new MercadoPagoClient\(/);
assert.match(moduleSrc, /forwardRef\(\(\) => BattleModule\)/);

console.log('payments-controller-contract.test.js passed');
