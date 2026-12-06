// The Bootcamp server end to end (as a child process): landing page and courses, built-in accounts (first account,
// sign-up rules, sign-in, password changes, the account CLI), per-person per-course progress, cookies behind HTTPS,
// the startup refusals, and that it never opens a connection to anywhere.
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer, refusesToStart, browser, doc, sha256hex, sleep } from './helpers.mjs';

const HTTPS = { 'X-Forwarded-Proto': 'https' };
const PW = 'correct horse battery';

describe('Bootcamp server', () => {
  let srv, web;
  before(async () => { srv = await startServer(); web = browser(srv.base); });
  after(() => srv.stop());

  test('health answers without sign-in', async () => {
    const h = await (await fetch(`${srv.base}/healthz`)).json();
    assert.equal(h.ok, true); assert.equal(h.app, 'bootcamp'); assert.equal(h.auth, true); assert.equal(h.courses, 2);
  });

  test('a new instance offers to create the first account; after that, sign-up is closed', async () => {
    assert.deepEqual(await (await web.req('/api/session')).json(), { user: null, signup: true, firstAccount: true, auth: true });
    const r = await web.signup('Alex', PW, { name: 'Alex D', next: '/claude/' });
    assert.equal(r.status, 201); assert.deepEqual(await r.json(), { ok: true, next: '/claude/' });
    const sid = web.jar.get('bootcamp_sid');
    assert.match(sid, /^[A-Za-z0-9_-]{43}$/, 'the cookie is 32 random bytes, nothing else');
    const me = await (await web.req('/claude/api/me')).json();
    assert.equal(me.username, 'alex', 'usernames are lowercase'); assert.equal(me.name, 'Alex D'); assert.equal(me.sync, true);
    const anon = browser(srv.base);
    assert.deepEqual(await (await anon.req('/api/session')).json(), { user: null, signup: false, firstAccount: false, auth: true });
    const second = await anon.signup('mallory', PW);
    assert.equal(second.status, 403); assert.equal((await second.json()).error, 'signup_closed'); assert.equal(anon.jar.size, 0);
    assert.match(srv.output(), /created account alex \(the first account\)/);
  });

  test('the landing page is public; courses, their content and their progress are not', async () => {
    const anon = browser(srv.base);
    assert.equal((await anon.req('/')).status, 200);
    assert.equal((await anon.req('/site.js')).status, 200);
    assert.equal((await anon.req('/courses.json')).status, 200);
    const course = await anon.req('/claude/');
    assert.equal(course.status, 302); assert.equal(course.headers.get('location'), '/?next=%2Fclaude%2F#signin');
    assert.equal((await anon.req('/claude')).headers.get('location'), '/claude/');
    assert.equal((await anon.req('/claude/login')).headers.get('location'), '/?next=%2Fclaude%2F#signin');
    assert.equal((await anon.req('/login?next=//evil.example/')).headers.get('location'), '/#signin');
    assert.equal((await anon.req('/claude/content.js')).status, 401);
    assert.equal((await anon.req('/aws/index.html', { headers: { Accept: 'text/html' } })).status, 302);
    assert.equal((await anon.sync('GET')).status, 401);
    assert.equal((await anon.req('/api/me')).status, 401);
    assert.equal((await anon.req('/api/progress')).status, 401);
    assert.equal((await anon.post('/api/account/password', { current: PW, password: 'x'.repeat(12) })).status, 401);
    // what the browser needs before sign-in (install prompt, icons) stays public
    assert.equal((await anon.req('/claude/manifest.webmanifest')).status, 200);
    assert.equal((await anon.req('/claude/icons/icon-192.png')).status, 200);
    assert.equal((await anon.req('/nope/')).status, 404);
    assert.equal((await anon.req('/../../etc/passwd')).status, 404);
  });

  test('sign-in: a wrong password and an unknown username get the same answer; the right one returns to the course', async () => {
    const b = browser(srv.base);
    const wrong = await b.login('alex', 'not the password');
    const unknown = await b.login('nobody', 'not the password');
    assert.equal(wrong.status, 401); assert.equal(unknown.status, 401);
    assert.deepEqual(await wrong.json(), await unknown.json());
    assert.equal(b.jar.size, 0);
    const ok = await b.login('ALEX', PW, { next: '/aws/' });
    assert.equal(ok.status, 200); assert.equal((await ok.json()).next, '/aws/');
    assert.equal((await b.req('/claude/')).status, 200);
    assert.equal((await b.req('/aws/content.js')).status, 200, 'one session for every course');
  });

  test('only known courses are valid return addresses (no open redirect)', async () => {
    for (const next of ['//evil.example/', 'https://evil.example/', '/unknown/', '/claude/../x/', '/api/']) {
      const r = await browser(srv.base).login('alex', PW, { next });
      assert.equal((await r.json()).next, '/', next);
    }
  });

  test('first sync: 404, create with If-None-Match: *, read back, 304 when unchanged', async () => {
    assert.equal((await web.sync('GET')).status, 404);
    const put = await web.sync('PUT', { headers: { 'If-None-Match': '*' }, body: doc({ completed: { a: 1 } }) });
    assert.equal(put.status, 201); const etag = put.headers.get('etag'); assert.match(etag, /^"[0-9a-f]{32}"$/);
    const get = await web.sync('GET'); assert.equal(get.status, 200); assert.equal(get.headers.get('etag'), etag);
    assert.deepEqual((await get.json()).data.completed, { a: 1 });
    assert.equal((await web.sync('GET', { headers: { 'If-None-Match': etag } })).status, 304);
    assert.equal((await web.sync('PUT', { headers: { 'If-None-Match': '*' }, body: doc() })).status, 412);
  });

  test('optimistic concurrency: a stale If-Match is rejected with 412', async () => {
    const etag = (await web.sync('GET')).headers.get('etag');
    assert.equal((await web.sync('PUT', { headers: { 'If-Match': etag }, body: doc({ completed: { a: 1, b: 2 } }) })).status, 200);
    assert.equal((await web.sync('PUT', { headers: { 'If-Match': etag }, body: doc({ completed: { z: 9 } }) })).status, 412);
  });

  test('an ETag weakened or suffixed by a proxy (W/…, …-gzip) still matches', async () => {
    for (const rewrite of [e => `${e.slice(0, -1)}-gzip"`, e => `W/${e}`]) {
      const etag = (await web.sync('GET')).headers.get('etag');
      assert.equal((await web.sync('GET', { headers: { 'If-None-Match': rewrite(etag) } })).status, 304);
      const put = await web.sync('PUT', { headers: { 'If-Match': rewrite(etag) }, body: doc({ completed: { a: 1, b: 2, [`r${Math.random()}`]: 1 } }) });
      assert.equal(put.status, 200, 'a rewritten validator must not cause a spurious 412');
    }
  });

  test('each course has its own progress document', async () => {
    assert.equal((await web.sync('GET', { course: 'aws' })).status, 404, 'claude progress is not aws progress');
    assert.equal((await web.sync('PUT', { course: 'aws', body: doc({}, { course: 'claude' }) })).status, 400, 'a claude document cannot be stored as aws');
    assert.equal((await web.sync('PUT', { course: 'aws', headers: { 'If-None-Match': '*' }, body: doc({ completed: { x: 1 } }, { course: 'aws' }) })).status, 201);
    assert.equal((await (await web.sync('GET')).json()).data.completed.x, undefined);
  });

  test('the landing page summary counts completed lessons per course', async () => {
    const p = await (await web.req('/api/progress')).json();
    assert.ok(p.courses.claude.completed >= 2); assert.equal(p.courses.aws.completed, 1);
    assert.equal((await (await web.req('/api/session')).json()).user.username, 'alex');
  });

  test('CSRF: state-changing calls need JSON or our header, and our origin', async () => {
    assert.equal((await web.req('/claude/api/sync', { method: 'PUT', body: doc(), headers: { Origin: srv.base } })).status, 403);
    assert.equal((await web.sync('PUT', { body: doc(), headers: { Origin: 'https://evil.example' } })).status, 403);
    assert.equal((await web.req('/claude/api/sync', { method: 'DELETE', headers: { 'X-Bootcamp-Sync': '1', Origin: 'https://evil.example' } })).status, 403);
    assert.equal((await web.req('/api/logout', { method: 'POST', headers: { Origin: 'https://evil.example' } })).status, 403);
    const b = browser(srv.base);
    assert.equal((await b.login('alex', PW, { headers: { Origin: 'https://evil.example' } })).status, 403, 'no sign-in from another site');
    const form = await b.req('/api/auth/login', { method: 'POST', body: `username=alex&password=${encodeURIComponent(PW)}`, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    assert.equal(form.status, 403, 'a cross-site form post cannot sign anyone in'); assert.equal(b.jar.size, 0);
    assert.equal((await web.post('/api/account/password', { current: PW, password: 'y'.repeat(12) }, { Origin: 'https://evil.example' })).status, 403);
  });

  test('documents are validated; oversized bodies are refused', async () => {
    assert.equal((await web.sync('PUT', { body: 'not json' })).status, 400);
    assert.equal((await web.sync('PUT', { body: JSON.stringify({ app: 'other', v: 1, data: {} }) })).status, 400);
    assert.equal((await web.sync('PUT', { body: JSON.stringify({ app: 'bootcamp/claude', v: 1, data: [] }) })).status, 400);
    assert.equal((await web.sync('PUT', { body: 'x'.repeat(4 * 1024 * 1024 + 10) })).status, 413);
    assert.equal((await web.sync('POST', { body: doc() })).status, 405);
    assert.equal((await browser(srv.base).post('/api/auth/login', { username: 'x'.repeat(9000) })).status, 413);
  });

  test('usage info reports the file and quota', async () => {
    const info = await (await web.sync('GET', { path: 'api/sync/info' })).json();
    assert.ok(info.used_bytes > 0); assert.equal(info.quota_bytes, 20 * 1024 * 1024); assert.ok(info.file.size > 0);
  });

  test('the CLI adds an account with a generated password; people are isolated from each other', async () => {
    const out = srv.cli('add', 'other', 'Other', 'Person');
    const password = /Password: (\S+)/.exec(out)[1];
    assert.ok(password.length >= 16);
    assert.match(srv.cli('list'), /alex[\s\S]*other\s+Other Person/);
    assert.throws(() => srv.cli('add', 'other'), /taken/);
    const them = browser(srv.base);
    assert.equal((await them.login('other', password)).status, 200);
    assert.equal((await them.sync('GET')).status, 404);
    assert.equal((await them.sync('PUT', { headers: { 'If-None-Match': '*' }, body: doc({ completed: { theirs: 1 } }) })).status, 201);
    assert.equal((await (await web.sync('GET')).json()).data.completed.theirs, undefined);
    assert.deepEqual((await (await them.req('/api/progress')).json()).courses, { claude: { completed: 1, lastStudied: null } });
  });

  test('changing your password keeps this browser signed in and signs out every other one', async () => {
    const phone = browser(srv.base); await phone.login('alex', PW);
    assert.equal((await phone.req('/api/me')).status, 200);
    let r = await web.post('/api/account/password', { current: 'wrong', password: 'a new password!' });
    assert.equal(r.status, 400); assert.match((await r.json()).message, /current password/);
    r = await web.post('/api/account/password', { current: PW, password: 'short' });
    assert.equal(r.status, 400); assert.match((await r.json()).message, /at least 10/);
    r = await web.post('/api/account/password', { current: PW, password: 'a new password!' });
    assert.equal(r.status, 200);
    assert.equal((await web.req('/api/me')).status, 200, 'this browser has a fresh session');
    assert.equal((await phone.req('/api/me')).status, 401, 'the other device is signed out');
    assert.equal((await browser(srv.base).login('alex', PW)).status, 401);
    assert.equal((await browser(srv.base).login('alex', 'a new password!')).status, 200);
    await sleep(5);
    r = await web.post('/api/account/password', { current: 'a new password!', password: PW }); // back, for the tests below
    assert.equal(r.status, 200);
  });

  test('the CLI resets a password (ending sessions) and removes accounts, keeping progress unless asked', async () => {
    const them = browser(srv.base);
    const pw1 = /Password: (\S+)/.exec(srv.cli('add', 'temp'))[1];
    assert.equal((await them.login('temp', pw1)).status, 200);
    assert.equal((await them.sync('PUT', { headers: { 'If-None-Match': '*' }, body: doc() })).status, 201);
    await sleep(5);
    const pw2 = /password for temp: (\S+)/.exec(srv.cli('reset-password', 'temp'))[1];
    assert.equal((await them.req('/api/me')).status, 401, 'reset ends existing sessions');
    assert.equal((await browser(srv.base).login('temp', pw1)).status, 401);
    assert.equal((await them.login('temp', pw2)).status, 200);
    const accounts = JSON.parse(fs.readFileSync(path.join(srv.data, 'users.json'), 'utf8')).users;
    const dir = path.join(srv.data, 'progress', sha256hex(`bootcamp:${Object.values(accounts).find(u => u.username === 'temp').id}`));
    assert.ok(fs.existsSync(dir));
    assert.match(srv.cli('remove', 'temp'), /progress stays/);
    assert.equal((await them.req('/api/me')).status, 401, 'removal ends sessions');
    assert.ok(fs.existsSync(dir));
    srv.cli('add', 'temp2'); assert.match(srv.cli('remove', 'temp2', '--delete-progress'), /and their progress/);
    assert.throws(() => srv.cli('remove', 'nobody'), /No account/);
  });

  test('progress and accounts are private on disk; sessions survive a restart and are encrypted at rest', async () => {
    const dirs = fs.readdirSync(path.join(srv.data, 'progress'));
    assert.ok(dirs.length >= 2 && dirs.every(d => /^[0-9a-f]{64}$/.test(d)), 'folders are hashes, never the account id');
    const withFiles = dirs.find(d => fs.readdirSync(path.join(srv.data, 'progress', d)).length);
    const f = path.join(srv.data, 'progress', withFiles, fs.readdirSync(path.join(srv.data, 'progress', withFiles))[0]);
    assert.equal(fs.statSync(f).mode & 0o777, 0o600);
    const usersFile = path.join(srv.data, 'users.json');
    assert.equal(fs.statSync(usersFile).mode & 0o777, 0o600);
    const accounts = fs.readFileSync(usersFile, 'utf8');
    assert.ok(!accounts.includes(PW), 'passwords are never stored'); assert.match(accounts, /"hash": "scrypt\$32768\$8\$1\$/);
    await srv.restart();
    assert.equal((await web.sync('GET')).status, 200);
    const raw = fs.readFileSync(path.join(srv.data, 'sessions.enc'));
    assert.ok(!raw.includes('alex') && !raw.includes(web.jar.get('bootcamp_sid')));
    assert.equal(fs.statSync(path.join(srv.data, 'sessions.enc')).mode & 0o777, 0o600);
  });

  test('delete removes the stored copy; sign-out ends the session', async () => {
    const w = browser(srv.base); await w.login('alex', PW);
    assert.ok([200, 201].includes((await w.sync('PUT', { course: 'aws', body: doc({}, { course: 'aws' }) })).status));
    assert.equal((await w.sync('DELETE', { course: 'aws' })).status, 204);
    assert.equal((await w.sync('GET', { course: 'aws' })).status, 404);
    const out = await w.req('/claude/api/logout', { method: 'POST', headers: { Origin: srv.base } });
    assert.equal(out.status, 200); assert.deepEqual(await out.json(), { ok: true });
    assert.equal((await w.sync('GET')).status, 401);
    assert.equal((await w.req('/claude/')).status, 302);
  });

  test('sign-in attempts are rate limited per username', async () => {
    const b = browser(srv.base);
    for (let i = 0; i < 10; i++) assert.equal((await b.login('other', 'wrong')).status, 401);
    const r = await browser(srv.base).login('other', 'wrong');
    assert.equal(r.status, 429); assert.match((await r.json()).message, /Wait a minute/);
  });

  test('behind HTTPS (trusted proxy) cookies are __Host- and Secure, and a planted bare cookie is ignored', async () => {
    const b = browser(srv.base);
    const r = await b.login('alex', PW, { headers: HTTPS });
    const set = r.headers.getSetCookie().find(c => c.startsWith('__Host-bootcamp_sid='));
    assert.ok(set, 'session cookie carries the __Host- prefix'); assert.match(set, /; Secure/); assert.match(set, /Path=\//); assert.doesNotMatch(set, /Domain=/i);
    assert.equal((await b.req('/claude/api/me', { headers: HTTPS })).status, 200);
    const planted = await fetch(`${srv.base}/claude/api/me`, { headers: { ...HTTPS, Cookie: `bootcamp_sid=${b.jar.get('__Host-bootcamp_sid')}` } });
    assert.equal(planted.status, 401, 'over HTTPS only the __Host- name counts');
  });
});

describe('sign-up, proxy trust and configuration', () => {
  test('ALLOW_SIGNUP=true lets anyone create an account, with checked usernames and passwords', async () => {
    const srv = await startServer({ env: { ALLOW_SIGNUP: 'true' } });
    try {
      assert.equal((await browser(srv.base).signup('first', PW)).status, 201);
      assert.equal((await (await fetch(`${srv.base}/api/session`)).json()).signup, true);
      const b = browser(srv.base);
      for (const [u, p, msg] of [['x', PW, /Usernames/], ['bad name', PW, /Usernames/], ['-dash', PW, /Usernames/], ['second', 'short', /at least 10/], ['FIRST', PW, /taken/]]) {
        const r = await b.signup(u, p);
        assert.equal(r.status, 400, u); assert.match((await r.json()).message, msg);
      }
      assert.equal((await b.signup('second', PW)).status, 201);
      assert.equal((await b.req('/api/me')).status, 200);
    } finally { srv.stop(); }
  });

  test('X-Forwarded-* from an untrusted peer is ignored (TRUST_PROXY names a host that does not resolve here)', async () => {
    const srv = await startServer({ env: { TRUST_PROXY: 'reverse-proxy.invalid' } });
    try {
      const r = await browser(srv.base).signup('alex', PW, { headers: HTTPS });
      assert.ok(r.headers.getSetCookie().some(c => c.startsWith('bootcamp_sid=') && !/Secure/.test(c)), 'not HTTPS: the header came from an untrusted peer');
    } finally { srv.stop(); }
  });

  test('AUTH_DISABLED=1 (local preview) serves every course without sign-in', async () => {
    const srv = await startServer({ env: { NODE_ENV: '', AUTH_DISABLED: '1', SESSION_SECRET: '' } });
    try {
      const s = await (await fetch(`${srv.base}/api/session`)).json();
      assert.equal(s.auth, false); assert.equal(s.signup, false); assert.equal(s.user.sub, 'local');
      assert.equal((await fetch(`${srv.base}/claude/content.js`)).status, 200);
    } finally { srv.stop(); }
  });

  test('SIGTERM stops the server cleanly', async () => {
    const srv = await startServer();
    const child = srv.child();
    const code = await new Promise(r => { child.once('exit', r); child.kill('SIGTERM'); });
    assert.equal(code, 0); assert.match(srv.output(), /SIGTERM, shutting down/);
    fs.rmSync(srv.www, { recursive: true, force: true });
  });

  test('it refuses to start without a long enough secret, with a PUBLIC_URL path, or with AUTH_DISABLED in production', async () => {
    let r = await refusesToStart({});
    assert.notEqual(r.code, 0); assert.match(r.out, /SESSION_SECRET must be at least 32/);
    r = await refusesToStart({ SESSION_SECRET: 'short' });
    assert.notEqual(r.code, 0); assert.match(r.out, /SESSION_SECRET/);
    r = await refusesToStart({ AUTH_DISABLED: '1', NODE_ENV: 'production' });
    assert.notEqual(r.code, 0); assert.match(r.out, /only for local previews/);
    r = await refusesToStart({ SESSION_SECRET: 'x'.repeat(40), PUBLIC_URL: 'https://x.example/bootcamp' });
    assert.notEqual(r.code, 0); assert.match(r.out, /without a path/);
  });
});

describe('no outgoing connections', () => {
  const SERVER_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

  test('the server code has no way to call out (no fetch, no HTTP/TLS/socket clients)', () => {
    for (const f of fs.readdirSync(SERVER_DIR).filter(f => f.endsWith('.js'))) {
      const src = fs.readFileSync(path.join(SERVER_DIR, f), 'utf8');
      assert.doesNotMatch(src, /\bfetch\(|https?\.(request|get)\(|node:https|node:tls|node:dgram|net\.(connect|createConnection)|new WebSocket|XMLHttpRequest/, f);
    }
  });

  test('a full session (sign-up, sign-in, sync, password change, restart) opens no outbound connection', async () => {
    // A preload that reports any TCP connection the server process opens and any DNS lookup it makes.
    const preload = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bootcamp-guard-')), 'guard.mjs');
    // (Listening on HOST=127.0.0.1 "looks up" that address locally; IP literals and localhost are not outbound.)
    fs.writeFileSync(preload, `import net from 'node:net'; import dns from 'node:dns';
const local = h => net.isIP(String(h)) || h === 'localhost';
const report = (what, h) => { if (!local(h)) console.error('OUTBOUND', what, h); };
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) { console.error('OUTBOUND CONNECTION', JSON.stringify(a[0])); return connect.apply(this, a); };
for (const k of ['lookup', 'resolve', 'resolve4', 'resolve6']) { const o = dns[k]; dns[k] = (...a) => { report('DNS', a[0]); return o(...a); }; }
const lookup = dns.promises.lookup; dns.promises.lookup = (...a) => { report('DNS', a[0]); return lookup(...a); };
`);
    const srv = await startServer({ env: { NODE_OPTIONS: `--import=${preload}` } });
    try {
      const b = browser(srv.base);
      assert.equal((await b.signup('solo', PW)).status, 201);
      assert.equal((await b.sync('PUT', { headers: { 'If-None-Match': '*' }, body: doc({ completed: { a: 1 } }) })).status, 201);
      assert.equal((await b.req('/api/progress')).status, 200);
      assert.equal((await b.post('/api/account/password', { current: PW, password: 'another password' })).status, 200);
      assert.equal((await browser(srv.base).login('solo', 'another password')).status, 200);
      await srv.restart();
      assert.equal((await b.req('/api/me')).status, 200);
      assert.doesNotMatch(srv.output(), /OUTBOUND/);
    } finally { srv.stop(); }
  });
});
