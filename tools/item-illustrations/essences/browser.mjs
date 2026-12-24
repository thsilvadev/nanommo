/** Opens page.js in a headless Chromium that can read the frontend's public files. */
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const repo = path.resolve(here, '../../..');
const frontend = path.join(repo, 'apps/frontend');

export async function openPage() {
  const require = createRequire(path.join(frontend, 'package.json'));
  const esbuild = require(require.resolve('esbuild', { paths: [path.join(repo, 'node_modules/.pnpm/esbuild@0.23.0/node_modules')] }));
  const { chromium } = createRequire(path.join(repo, 'package.json'))('playwright');
  const js = (await esbuild.build({ entryPoints: [path.join(here, 'page.js')], bundle: true, write: false, format: 'esm', nodePaths: [path.join(frontend, 'node_modules')], logLevel: 'error' })).outputFiles[0].text;
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    if (url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<body><script type="module" src="/page.js"></script>'); }
    if (url === '/page.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(js); }
    const file = path.join(frontend, 'public', url);
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200); fs.createReadStream(file).pipe(res);
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/snap/bin/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.error(String(error)));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.ready);
  return { page, close: async () => { await browser.close(); server.close(); } };
}
