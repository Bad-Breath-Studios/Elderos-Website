/**
 * All nine elderos.io sites from one Cloudflare Worker. The files are the Worker's static assets:
 * one folder per site, plus shared/, which every site sees at /shared/ (publish.mjs puts them there).
 * The rules below replace each site's .htaccess; worker.test.mjs checks that the two agree.
 *
 * The test copy (PREVIEW_TOKEN set) shows nothing without its secret link:
 *   /__preview/<token>/               -> a list of the sites
 *   /__preview/<token>/<Site>/<path>  -> remembers the site in a cookie and opens <path> on it
 */

/** missing: what an unknown address gives. page = index.html with 404, app = index.html with 200, none = plain 404. */
export const SITES = {
  Home: { hosts: ['elderos.io', 'www.elderos.io'], missing: 'none' },
  Hiscores: { hosts: ['hiscores.elderos.io'], missing: 'none' },
  Play: { hosts: ['play.elderos.io'], missing: 'none' },
  Staff: { hosts: ['staff.elderos.io'], missing: 'page', cdnjs: true },
  Vote: { hosts: ['vote.elderos.io'], missing: 'page' },
  // News runs an inline script and two from jsdelivr, so it only has the framing rule, as before.
  News: { hosts: ['news.elderos.io'], missing: 'none', csp: "frame-ancestors 'none'" },
  Adventurers: { hosts: ['adventurers.elderos.io'], missing: 'app' },
  Account: { hosts: ['account.elderos.io'], missing: 'page' },
  Store: { hosts: ['store.elderos.io'], missing: 'page', img: 'https://api.elderos.io' },
};

const FILE = /^[A-Za-z0-9_][A-Za-z0-9._-]*(\/[A-Za-z0-9_][A-Za-z0-9._-]*)*$/;
const COOKIE = 'elderos_preview';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};

export function csp(name) {
  const { cdnjs, img, csp: own } = SITES[name];
  if (own) return own;
  const extra = cdnjs ? ' https://cdnjs.cloudflare.com' : '';
  return [
    "default-src 'self'",
    `script-src 'self'${extra}`,
    `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com${extra}`,
    "font-src 'self' https://fonts.gstatic.com",
    `img-src 'self' https://cdn.discordapp.com data:${img ? ` ${img}` : ''}`,
    "connect-src 'self' https://api.elderos.io",
    "frame-ancestors 'none'",
  ].join('; ');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    const host = url.hostname.toLowerCase();
    const live = Object.keys(SITES).find((name) => SITES[name].hosts.includes(host));
    if (live) {
      if (url.protocol === 'http:') return redirect(`https://${url.host}${url.pathname}${url.search}`, 301);
      return serve(request, env, url, live);
    }
    return preview(request, env, url);
  },
};

async function serve(request, env, url, name) {
  const moved = redirectFor(name, url);
  if (moved) return redirect(moved.to, moved.status);

  const path = decode(url.pathname).slice(1);
  for (const file of candidates(name, path)) {
    const found = await asset(request, env, file.startsWith('shared/') ? file : `${name}/${file}`);
    if (found) return answer(found, name, file, found.status);
  }
  const { missing } = SITES[name];
  if (missing !== 'none') {
    // no If-None-Match here: a 404 must carry its page
    const index = await asset(new Request(request.url, { method: request.method }), env, `${name}/index.html`);
    if (index) return answer(index, name, 'index.html', missing === 'app' ? 200 : 404);
  }
  const headers = new Headers({ ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' });
  return new Response(request.method === 'HEAD' ? null : 'Page not found', { status: 404, headers });
}

/** The files an address can mean, best first. */
export function candidates(name, path) {
  if (path === '') return ['index.html'];
  if (name === 'Store') {
    const checkout = /^checkout\/(success|cancel)\/?$/.exec(path);
    if (checkout) return [`checkout-${checkout[1]}.html`];
  }
  const files = FILE.test(path) ? [path] : [];
  if (name === 'Account') {
    const page = /^([a-z-]+)\/?$/.exec(path);
    if (page) files.push(`${page[1]}.html`);
  }
  return files;
}

export function redirectFor(name, url) {
  if (name === 'Home') {
    const ref = /^\/ref=([A-Za-z0-9_-]{1,32})\/?$/.exec(decode(url.pathname));
    if (ref) return { to: `/?ref=${ref[1]}`, status: 302 };
  }
  if (name === 'Account' && /^\/security(\.html)?\/?$/.test(url.pathname)) return { to: '/#security', status: 301 };
  return null;
}

async function asset(request, env, file) {
  const response = await env.ASSETS.fetch(new Request(`https://assets.local/${file}`, { method: request.method, headers: request.headers }));
  if (response.ok || response.status === 304) return response;
  await response.body?.cancel();
  return null;
}

function answer(found, name, file, status) {
  const headers = new Headers(found.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) headers.set(key, value);
  headers.set('Content-Security-Policy', csp(name));
  headers.set('Cache-Control', cacheControl(file));
  return new Response(found.body, { status, headers });
}

/** Pages are checked on every visit; scripts and styles carry ?v= and are kept an hour. */
export function cacheControl(file) {
  if (file.endsWith('.html')) return 'no-cache';
  if (/\.(css|js)$/.test(file)) return 'public, max-age=3600';
  return file.endsWith('.json') ? 'public, max-age=300' : 'public, max-age=604800';
}

async function preview(request, env, url) {
  const token = env.PREVIEW_TOKEN;
  if (!token) return hidden();
  const link = /^\/__preview\/([^/]+)(?:\/([A-Za-z]*)(\/.*)?)?$/.exec(url.pathname);
  if (link) {
    if (link[1] !== token) return hidden();
    if (!link[2]) return menu(token);
    if (!Object.hasOwn(SITES, link[2])) return hidden();
    // one leading slash only: "//host" would leave this site
    const to = `/${(link[3] ?? '/').replace(/^[/\\]+/, '')}${url.search}`;
    const response = redirect(to, 302);
    response.headers.set('Set-Cookie', `${COOKIE}=${token}.${link[2]}; Path=/; Secure; HttpOnly; SameSite=Lax`);
    return response;
  }
  const cookie = new RegExp(`(?:^|;\\s*)${COOKIE}=([^;.]+)\\.([A-Za-z]+)`).exec(request.headers.get('Cookie') ?? '');
  if (!cookie || cookie[1] !== token || !Object.hasOwn(SITES, cookie[2])) return hidden();
  const response = await serve(request, env, url, cookie[2]);
  response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  response.headers.set('Cache-Control', 'private, no-cache'); // the same address shows a different site after a switch
  return response;
}

function menu(token) {
  const links = Object.keys(SITES).map((name) => `<li><a href="/__preview/${token}/${name}/">${name}</a></li>`).join('');
  const html = `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Elderos test sites</title><style>body{background:#161616;color:#eee;font:18px system-ui;max-width:32rem;margin:3rem auto;padding:0 1rem}a{color:#f0a030;display:block;padding:.5rem 0}ul{list-style:none;padding:0}</style>
<h1>Elderos test sites</h1><p>Pick a site. One is open at a time: come back to this page to switch. Links in the top menu and footer go to the live sites.</p><ul>${links}</ul></html>`;
  return new Response(html, { headers: { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" } });
}

function hidden() {
  return new Response('Not found', { status: 404, headers: { 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' } });
}

function redirect(to, status) {
  return new Response(null, { status, headers: { ...SECURITY_HEADERS, Location: to } });
}

function decode(path) {
  try { return decodeURIComponent(path); } catch { return path; }
}
