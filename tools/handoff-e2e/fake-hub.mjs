// A stand-in for the Hub, for the sign-in-from-the-game page tests. In memory only, unsigned test tokens.
// usage: node tools/handoff-e2e/fake-hub.mjs   (127.0.0.1:8084; refuses to start when something already listens there)
import { createServer } from 'node:http';
import { connect } from 'node:net';

const PORT = 8084;
const CODE = 'G'.repeat(43);
const STAFF_CODE = 'S'.repeat(43);
const AUTHENTICATOR_CODE = '654321';

let used;
let options; // set by /__reset and /__set
let wrong;
let log; // every request: { method, path, body, userAgent }
function reset(wanted) {
  used = new Set();
  options = { password: 'right-password', lockedPages: [], handoffDelay: 0, failNext: false, ...wanted };
  wrong = 0;
  log = [];
}
reset();

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
const token = (claims) => `x.${b64({ exp: Math.floor(Date.now() / 1000) + 3600, ...claims })}.y`;
const account = (username) => ({ username, twoFactorEnabled: false, isStaff: username === 'StaffSam' });

function claimsOf(req) {
  const m = /^Bearer x\.([^.]+)\.y$/.exec(req.headers.authorization || '');
  if (!m) return null;
  try {
    const claims = JSON.parse(Buffer.from(m[1], 'base64').toString());
    return claims.exp * 1000 > Date.now() ? claims : null;
  } catch {
    return null;
  }
}

const fail = (status, error, message) => [status, { success: false, error, message }];

const SECURITY = {
  '/api/auth/2fa/setup': () => ({ success: true, secret: 'JBSWY3DPEHPK3PXP', qrCodeSvg: '<svg xmlns="http://www.w3.org/2000/svg"/>' }),
  '/api/auth/2fa/verify-setup': () => ({ success: true, backupCodes: ['AAAA-BBBB'] }),
  '/api/auth/discord/unlink': (user) => ({ success: true, account: account(user) }),
  '/api/auth/change-display-name': (user) => ({ success: true, account: account(user) }),
};

function answer(req, path, body) {
  if (req.method === 'POST' && path === '/api/auth/handoff') {
    const name = { [CODE]: 'GameBob', [STAFF_CODE]: 'StaffSam' }[body?.code];
    if (!name || used.has(name)) return fail(401, 'invalid_code', 'This sign-in link has expired. Please log in.');
    used.add(name);
    return [200, { success: true, token: token({ sub: name, username: name, origin: 'game' }), account: account(name) }];
  }
  if (req.method === 'GET' && path === '/api/v1/public/site-status') {
    return [200, { lockdown: false, lockedPages: options.lockedPages, registrationOpen: true }];
  }
  const me = path === '/api/auth/me' && req.method === 'GET';
  const security = req.method === 'POST' && Object.hasOwn(SECURITY, path);
  if (!me && !security) return fail(404, 'not_found', 'Not found');

  const claims = claimsOf(req);
  if (!claims) return fail(401, 'invalid_token', 'Please log in again.');
  if (me) return [200, { success: true, account: account(claims.sub) }];
  if (claims.origin === 'game') {
    const proof = body?.reauth;
    if (!proof) return fail(403, 'reauth_required', 'Confirm your password or 2FA code to change this.');
    if (wrong >= 5) return fail(429, 'reauth_locked', 'Too many wrong attempts. Try again later.');
    if (proof !== options.password && proof !== AUTHENTICATOR_CODE) {
      wrong++;
      return fail(401, 'reauth_failed', 'That password or code is not right.');
    }
    if (options.failNext) {
      options.failNext = false;
      return fail(500, 'error', 'Something broke.');
    }
  }
  return [200, SECURITY[path](claims.sub)];
}

const server = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') {
    res.writeHead(204).end();
    return;
  }
  let raw = '';
  req.on('data', (chunk) => { raw += chunk; });
  req.on('end', () => {
    const path = req.url.split('?')[0];
    let body = null;
    try { body = raw ? JSON.parse(raw) : null; } catch { /* stays null */ }
    let status = 200;
    let data;
    if (path === '/__reset' && req.method === 'POST') {
      reset(body);
      data = { success: true };
    } else if (path === '/__set' && req.method === 'POST') {
      Object.assign(options, body);
      data = { success: true };
    } else if (path === '/__log') {
      data = log;
    } else {
      log.push({ method: req.method, path, body, userAgent: req.headers['user-agent'] });
      [status, data] = answer(req, path, body);
    }
    const reply = () => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    setTimeout(reply, path === '/api/auth/handoff' ? options.handoffDelay : 0);
  });
});

/** True when something answers on the port. Binding alone would miss a server on ::1 or (on Windows) on 0.0.0.0. */
const listening = (host) => new Promise((resolve) => {
  const socket = connect({ host, port: PORT });
  const done = (value) => { socket.destroy(); resolve(value); };
  socket.setTimeout(1000, () => done(false));
  socket.once('connect', () => done(true));
  socket.once('error', () => done(false));
});

function refuse() {
  console.error(`fake-hub: port ${PORT} is already in use (is a real Hub running?). Not starting.`);
  process.exit(3);
}
if ((await listening('127.0.0.1')) || (await listening('::1'))) refuse();
server.on('error', refuse);
server.listen(PORT, '127.0.0.1', () => console.log(`fake-hub on http://127.0.0.1:${PORT}`));
