// Publishes the nine sites to Cloudflare (worker.js). Only committed files go out.
//   node hosting/publish.mjs --test   the private test copy (elderos-sites-test), from any branch
//   node hosting/publish.mjs --live   the real sites (elderos-sites): only from a clean, pushed main
//   add --dry-run to build and check without publishing
// Uses the wrangler (and its login) of Elderos-Deploy/worker.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { SITES } from './worker.js';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const live = process.argv.includes('--live');
const dryRun = process.argv.includes('--dry-run');
if (live === process.argv.includes('--test')) fail('say --test or --live');

const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
if (git('status', '--porcelain')) fail('uncommitted changes: commit them first');
if (live) {
  git('fetch', '-q', 'origin');
  if (git('rev-parse', 'HEAD') !== git('rev-parse', 'origin/main')) fail('--live publishes pushed main only');
}

let wrangler;
for (let dir = repo; !wrangler && dirname(dir) !== dir; dir = dirname(dir)) {
  const file = join(dir, 'Elderos-Deploy/worker/node_modules/wrangler/bin/wrangler.js');
  if (existsSync(file)) wrangler = file;
}
if (!wrangler) fail('wrangler not found: run npm install in Elderos-Deploy/worker');

const out = join(tmpdir(), live ? 'elderos-sites' : 'elderos-sites-test');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'assets'), { recursive: true });
for (const folder of [...Object.keys(SITES), 'shared']) {
  cpSync(join(repo, folder), join(out, 'assets', folder), { recursive: true, filter: (file) => !/[\\/]\.[^\\/]*$/.test(file) });
}
cpSync(join(repo, 'hosting/worker.js'), join(out, 'worker.js'));
writeFileSync(join(out, 'wrangler.json'), JSON.stringify({
  name: live ? 'elderos-sites' : 'elderos-sites-test',
  main: 'worker.js',
  compatibility_date: '2025-01-01',
  workers_dev: !live,
  // Each host also needs its proxied DNS record (a placeholder address): without the record or the route the site is down.
  ...(live && { routes: Object.values(SITES).flatMap((s) => s.hosts).map((host) => ({ pattern: `${host}/*`, zone_name: 'elderos.io' })) }),
  preview_urls: false,
  assets: { directory: './assets', binding: 'ASSETS', run_worker_first: true, html_handling: 'none', not_found_handling: 'none' },
}, null, 2));

const files = readdirSync(join(out, 'assets'), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length;
console.log(`${git('rev-parse', '--short', 'HEAD')}: ${files} files for ${live ? 'the LIVE sites' : 'the test copy'}`);
execFileSync(process.execPath, [wrangler, 'deploy', ...(dryRun ? ['--dry-run'] : [])], { cwd: out, stdio: 'inherit' });

function fail(message) {
  console.error(message);
  process.exit(1);
}
