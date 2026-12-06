// Bootcamp web server: serves the landing page (/) and every course (/<course>/) built by core/tools/build-site.mjs,
// signs people in with their Bootcamp account (username + password, server/users.js), and stores each person's
// progress per course. Zero npm dependencies (Node 20+). Makes no outbound requests.
//
// Environment (names and comments in .env.example):
//   SESSION_SECRET          random string, 32+ characters; encrypts the session store (required unless AUTH_DISABLED=1)
//   PUBLIC_URL              this instance's address, e.g. https://bootcamp.example.com (default http://localhost:$PORT);
//                           requests that change data must come from this origin
//   ALLOW_SIGNUP            true: anyone who can reach the sign-in page may create an account. The first account can
//                           always be created; after that, add people with server/users-cli.js
//   PORT (8080), HOST (0.0.0.0), WEB_ROOT (../dist), DATA_DIR (../data), SESSION_DAYS (30), PROGRESS_QUOTA_MB (20),
//   TRUST_PROXY (loopback; see server/net.js)
//   AUTH_DISABLED=1         local preview only (npm run dev): no sign-in. Refused when NODE_ENV=production
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { lookup as dnsLookup } from 'node:dns/promises';
import { fileURLToPath } from 'node:url';
import { createSessionStore } from './sessions.js';
import { createProgressStore, COURSE_ID } from './progress.js';
import { createSync } from './sync.js';
import { createUserStore } from './users.js';
import { proxyTrust } from './net.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
loadEnvFile(path.join(HERE, '..', '.env')); // running without Docker: read ./.env (variables already set win)

const AUTH_DISABLED = process.env.AUTH_DISABLED === '1';
if (AUTH_DISABLED && process.env.NODE_ENV === 'production') fail('AUTH_DISABLED=1 is only for local previews, never with NODE_ENV=production');
const SESSION_SECRET = process.env.SESSION_SECRET || '';
if (!AUTH_DISABLED && SESSION_SECRET.length < 32) fail('SESSION_SECRET must be at least 32 characters (openssl rand -base64 48)');

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
const WEB_ROOT = path.resolve(process.env.WEB_ROOT || path.join(HERE, '..', 'dist'));
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(HERE, '..', 'data'));
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');
let PUBLIC_ORIGIN;
try { PUBLIC_ORIGIN = new URL(PUBLIC_URL).origin; } catch { fail(`PUBLIC_URL is not a URL: ${PUBLIC_URL}`); }
if (new URL(PUBLIC_URL).pathname !== '/') fail('PUBLIC_URL must be an origin without a path: Bootcamp is served at the root of its own host name');
const SESSION_DAYS = Number(process.env.SESSION_DAYS || 30);
const ALLOW_SIGNUP = /^(1|true|yes|on)$/i.test(String(process.env.ALLOW_SIGNUP || '').trim());
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };
const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY',
};

function fail(msg) { console.error(`bootcamp: ${msg}`); process.exit(1); }
function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

// ---------------------------------------------------------------- courses (from the build)
function readCourses() {
  try {
    const list = JSON.parse(fs.readFileSync(path.join(WEB_ROOT, 'courses.json'), 'utf8')).courses;
    return new Map(list.filter(c => COURSE_ID.test(c.id)).map(c => [c.id, c]));
  } catch (e) { fail(`cannot read ${path.join(WEB_ROOT, 'courses.json')} (build first: npm run build): ${e.message}`); }
}
const COURSES = readCourses();

// ---------------------------------------------------------------- proxy, accounts, sessions, progress
const proxy = proxyTrust(process.env.TRUST_PROXY || 'loopback', { lookup: dnsLookup });
const fromProxy = req => proxy.trusts(req.socket.remoteAddress || '');
const isHttps = req => fromProxy(req) && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
const clientIp = req => (fromProxy(req) && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress;

const users = createUserStore({ dir: DATA_DIR });
const sessions = AUTH_DISABLED ? null : createSessionStore({ dir: DATA_DIR, secret: SESSION_SECRET, days: SESSION_DAYS });
const store = createProgressStore({ dir: DATA_DIR, quotaBytes: Number(process.env.PROGRESS_QUOTA_MB || 20) * 1024 * 1024 });
/** Anyone may create an account while ALLOW_SIGNUP is on, and while there is no account at all (the first one). */
const signupOpen = () => !AUTH_DISABLED && (ALLOW_SIGNUP || users.count() === 0);

// Over HTTPS the session cookie carries the __Host- prefix (Secure, Path=/, no Domain), so another site under the same
// parent domain cannot plant or overwrite it. Only the name that matches the request's scheme is ever read.
const SESSION_COOKIE = 'bootcamp_sid';
const cookieName = req => (isHttps(req) ? `__Host-${SESSION_COOKIE}` : SESSION_COOKIE);
const cookieAttrs = req => `HttpOnly; SameSite=Lax; Path=/${isHttps(req) ? '; Secure' : ''}`;
function cookieOf(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) { const [k, ...v] = part.trim().split('='); if (k === name) return v.join('='); }
  return null;
}
/** The signed-in person, or null. A session ends when its account is removed or its password changes. */
function readSession(req) {
  if (AUTH_DISABLED) return { sub: 'local', u: 'local', n: 'Local preview' };
  const sid = cookieOf(req, cookieName(req));
  const s = sessions.get(sid);
  if (!s) return null;
  const u = users.get(s.sub);
  if (!u || (s.created || 0) < u.passwordChanged) { sessions.destroy(sid); return null; }
  return { sub: u.id, u: u.username, n: u.name };
}
function startSession(req, account) {
  sessions.destroy(cookieOf(req, cookieName(req))); // a new sign-in replaces any previous session on this browser
  const sid = sessions.create({ sub: account.id });
  return `${cookieName(req)}=${sid}; ${cookieAttrs(req)}; Max-Age=${SESSION_DAYS * 86400}`;
}
const endSessionCookie = req => `${cookieName(req)}=; ${cookieAttrs(req)}; Max-Age=0`;

// small fixed-window rate limiter (per key, per minute)
const hits = new Map();
function limited(key, max = 30) {
  const now = Date.now(); const h = hits.get(key) || { n: 0, reset: now + 60e3 };
  if (now > h.reset) { h.n = 0; h.reset = now + 60e3; }
  h.n++; hits.set(key, h); if (hits.size > 5000) hits.clear();
  return h.n > max;
}

// ---------------------------------------------------------------- responses
function send(res, status, body, headers = {}) {
  const isJson = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(status, { ...SECURITY_HEADERS, 'Cache-Control': 'no-store', ...(isJson ? { 'Content-Type': 'application/json' } : {}), ...headers });
  res.end(isJson ? JSON.stringify(body) : body);
}
const redirect = (res, location, cookies = []) => send(res, 302, '', { Location: location, ...(cookies.length ? { 'Set-Cookie': cookies } : {}) });
/** Where to go after sign-in: only the landing page or a known course (never an open redirect). */
const safeNext = v => { const m = /^\/([a-z][a-z0-9-]{0,30})\/$/.exec(String(v || '')); return m && COURSES.has(m[1]) ? m[0] : '/'; };
const home = next => `/${next && next !== '/' ? `?${new URLSearchParams({ next })}` : ''}#signin`;

const syncApi = createSync({ store, send, publicOrigin: PUBLIC_ORIGIN, limiter: limited });

function serveFile(req, res, rel, { course = null } = {}) {
  const file = path.resolve(WEB_ROOT, rel || 'index.html');
  if (file !== WEB_ROOT && !file.startsWith(WEB_ROOT + path.sep)) return send(res, 404, { error: 'not found' });
  let st; try { st = fs.statSync(file); } catch { return send(res, 404, { error: 'not found' }); }
  if (st.isDirectory()) return serveFile(req, res, path.join(rel, 'index.html'), { course });
  const etag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
  const cache = /\.[0-9a-f]{10}\.js$/.test(file) ? 'private, max-age=31536000, immutable'
    : /\/(vendor|icons|landing)\//.test(file) ? 'private, max-age=604800' : 'no-cache';
  const headers = { ...SECURITY_HEADERS, 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': cache, ETag: etag, 'Last-Modified': st.mtime.toUTCString() };
  if (course && path.basename(file) === 'sw.js') headers['Service-Worker-Allowed'] = `/${course}/`;
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
  res.writeHead(200, { ...headers, 'Content-Length': st.size });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

const me = session => ({ sub: session.sub, username: session.u, name: session.n, sync: true });

/** Per-course summary for the landing page: lessons completed and when the person last studied there. */
function progressSummary(sub) {
  const out = {};
  for (const id of COURSES.keys()) {
    const d = store.data(sub, id);
    if (!d) continue;
    const visited = Object.values(d.visited || {}).filter(Number.isFinite);
    out[id] = { completed: Object.keys(d.completed || {}).length, lastStudied: visited.length ? Math.max(...visited) : null };
  }
  return out;
}

// ---------------------------------------------------------------- sign-in, sign-up, password, sign-out (JSON, same origin)
/** The JSON body of a state-changing call from our own pages, or null. A JSON content type cannot be sent cross-site
 *  without a CORS preflight (which this server never grants), and the Origin, when the browser sends one, must be ours. */
async function readJson(req, res, max = 8192) {
  const origin = req.headers.origin;
  if ((origin && origin !== PUBLIC_ORIGIN) || !/^application\/json\b/.test(req.headers['content-type'] || '')) { send(res, 403, { error: 'forbidden' }); return null; }
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) { send(res, 413, { error: 'too_large' }); return null; } chunks.push(c); }
  try { const o = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (o && typeof o === 'object' && !Array.isArray(o)) return o; } catch { /* below */ }
  send(res, 400, { error: 'bad_request' }); return null;
}
const tooMany = res => send(res, 429, { error: 'too_many_requests', message: 'Too many attempts. Wait a minute and try again.' });
const SIGNUP_CLOSED = { error: 'signup_closed', message: 'New accounts are created by whoever runs this Bootcamp. Ask them for one.' };

async function signIn(req, res) {
  if (AUTH_DISABLED) return send(res, 200, { ok: true, next: '/' });
  if (limited(`auth:${clientIp(req)}`)) return tooMany(res);
  const b = await readJson(req, res); if (!b) return;
  if (limited(`login:${String(b.username || '').trim().toLowerCase().slice(0, 40)}`, 10)) return tooMany(res);
  const account = await users.authenticate(b.username, b.password);
  if (!account) return send(res, 401, { error: 'invalid_credentials', message: 'Wrong username or password.' });
  console.log(`bootcamp: signed in ${account.username}`);
  return send(res, 200, { ok: true, next: safeNext(b.next) }, { 'Set-Cookie': [startSession(req, account)] });
}

async function signUp(req, res) {
  if (!signupOpen()) return send(res, 403, SIGNUP_CLOSED);
  if (limited(`auth:${clientIp(req)}`)) return tooMany(res);
  const b = await readJson(req, res); if (!b) return;
  if (!signupOpen()) return send(res, 403, SIGNUP_CLOSED);
  let account;
  try { account = await users.create({ username: b.username, password: b.password, name: b.name }); }
  catch (e) { return send(res, 400, { error: 'invalid', message: e.message }); }
  console.log(`bootcamp: created account ${account.username}${users.count() === 1 ? ' (the first account)' : ''}`);
  return send(res, 201, { ok: true, next: safeNext(b.next) }, { 'Set-Cookie': [startSession(req, account)] });
}

async function changePassword(req, res) {
  const s = readSession(req);
  if (!s || AUTH_DISABLED) return send(res, 401, { error: 'signin_required' });
  if (limited(`auth:${clientIp(req)}`)) return tooMany(res);
  const b = await readJson(req, res); if (!b) return;
  if (!(await users.authenticate(s.u, b.current))) return send(res, 400, { error: 'invalid', message: 'Your current password is not right.' });
  try { await users.setPassword(s.sub, b.password); } catch (e) { return send(res, 400, { error: 'invalid', message: e.message }); }
  console.log(`bootcamp: ${s.u} changed their password`);
  // Every other session of this account has ended; this browser gets a fresh one.
  return send(res, 200, { ok: true }, { 'Set-Cookie': [startSession(req, users.get(s.sub))] });
}

function signOut(req, res) {
  const origin = req.headers.origin;
  if (origin && origin !== PUBLIC_ORIGIN) return send(res, 403, { error: 'cross-origin' });
  sessions?.destroy(cookieOf(req, cookieName(req)));
  return send(res, 200, { ok: true }, { 'Set-Cookie': endSessionCookie(req) });
}

// ---------------------------------------------------------------- routes
async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  let p;
  try { p = decodeURIComponent(url.pathname); } catch { return send(res, 400, { error: 'bad path' }); }
  const m = req.method;

  if (p === '/healthz') return send(res, 200, { ok: true, app: 'bootcamp', auth: !AUTH_DISABLED, courses: COURSES.size, version: readVersion() });

  // ---- site-wide API
  if (p === '/api/auth/login' && m === 'POST') return signIn(req, res);
  if (p === '/api/auth/signup' && m === 'POST') return signUp(req, res);
  if (p === '/api/account/password' && m === 'POST') return changePassword(req, res);
  if (p === '/api/logout' && m === 'POST') return signOut(req, res);
  if (p === '/api/session' && m === 'GET') {
    const s = readSession(req);
    return send(res, 200, { user: s ? me(s) : null, signup: signupOpen(), firstAccount: !AUTH_DISABLED && users.count() === 0, auth: !AUTH_DISABLED });
  }
  if (p === '/api/me' || p === '/api/progress') {
    const s = readSession(req);
    if (!s) return send(res, 401, { error: 'signin_required' });
    return send(res, 200, p === '/api/me' ? me(s) : { courses: progressSummary(s.sub) });
  }
  if (p.startsWith('/api/')) return send(res, 404, { error: 'not found' });
  if (p === '/login' || p === '/login.html') return redirect(res, home(safeNext(url.searchParams.get('next'))));

  // ---- a course: /<course>/...
  const cm = /^\/([a-z][a-z0-9-]{0,30})(\/.*)?$/.exec(p);
  if (cm && COURSES.has(cm[1])) {
    const course = cm[1];
    if (!cm[2]) return redirect(res, `/${course}/`);
    const rel = cm[2].slice(1); // path inside the course, no leading slash
    if (rel === 'login' || rel === 'login.html') return redirect(res, home(`/${course}/`));
    if (rel === 'manifest.webmanifest' || rel.startsWith('icons/')) return serveFile(req, res, `${course}/${rel}`, { course });
    if (rel === 'api/logout' && m === 'POST') return signOut(req, res);
    const session = readSession(req);
    if (!session) {
      const wantsHtml = rel === '' || rel === 'index.html' || (req.headers.accept || '').includes('text/html');
      return wantsHtml ? redirect(res, home(`/${course}/`)) : send(res, 401, { error: 'signin_required', login: home(`/${course}/`) });
    }
    if (rel === 'api/me') return send(res, 200, me(session));
    if (rel === 'api/sync' || rel === 'api/sync/info') return syncApi(req, res, { course, p: rel, session });
    if (rel.startsWith('api/')) return send(res, 404, { error: 'not found' });
    if (m !== 'GET' && m !== 'HEAD') return send(res, 405, { error: 'method not allowed' });
    return serveFile(req, res, `${course}/${rel}`, { course });
  }

  // ---- the landing page and its assets are public (it shows the sign-in card or, when signed in, your courses)
  if (m !== 'GET' && m !== 'HEAD') return send(res, 405, { error: 'method not allowed' });
  const rel = p.slice(1);
  if (rel === '' || rel === 'index.html' || /^(site\.(css|js)|courses\.json|favicon\.svg|(icons|landing)\/[\w.-]+)$/.test(rel)) return serveFile(req, res, rel);
  return send(res, 404, { error: 'not found' });
}

let version = null;
function readVersion() { if (version === null) { try { version = fs.readFileSync(path.join(WEB_ROOT, 'VERSION'), 'utf8').trim(); } catch { version = 'dev'; } } return version; }

await proxy.refresh(); // resolve the proxy's name (TRUST_PROXY=<host name>) before taking requests
setInterval(() => proxy.refresh().catch(() => {}), 60e3).unref();
if (!AUTH_DISABLED) {
  const n = users.count();
  console.log(n ? `bootcamp: ${n} account${n === 1 ? '' : 's'}; sign-up ${ALLOW_SIGNUP ? 'open (ALLOW_SIGNUP)' : 'closed (add people with server/users-cli.js)'}`
    : 'bootcamp: no accounts yet: open the site and create the first one (or use server/users-cli.js add <username>)');
}

const server = http.createServer((req, res) => handle(req, res).catch(e => { console.error(e); if (!res.headersSent) send(res, 500, { error: 'internal error' }); }));
server.listen(PORT, HOST, () => console.log(`bootcamp: http://${HOST}:${PORT}/ (${AUTH_DISABLED ? 'sign-in DISABLED (local preview)' : `public URL ${PUBLIC_URL}`}; courses ${[...COURSES.keys()].join(', ')}; trust proxy ${process.env.TRUST_PROXY || 'loopback'}; serving ${WEB_ROOT})`));
let stopping = false;
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => {
  if (stopping) return; stopping = true;
  console.log(`bootcamp: ${sig}, shutting down`);
  sessions?.flush();
  server.close(() => process.exit(0));
  server.closeIdleConnections?.();
  setTimeout(() => process.exit(0), 5000).unref();
});
