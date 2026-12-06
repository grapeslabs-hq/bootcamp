// Test helpers for the Bootcamp server: a minimal built site (two courses), the server itself as a child process,
// the account CLI, and a tiny cookie-keeping browser.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SERVER = path.join(HERE, '..', 'index.js');
export const CLI = path.join(HERE, '..', 'users-cli.js');
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const sha256hex = s => createHash('sha256').update(s).digest('hex');

export const freePort = () => new Promise(res => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });

// ---------------------------------------------------------------- a minimal built site: the landing page and two courses
export const COURSES = ['claude', 'aws'];
export function makeSite() {
  const www = fs.mkdtempSync(path.join(os.tmpdir(), 'bootcamp-www-'));
  fs.writeFileSync(path.join(www, 'index.html'), '<title>Bootcamp</title>');
  fs.writeFileSync(path.join(www, 'site.js'), '/* landing */');
  fs.writeFileSync(path.join(www, 'courses.json'), JSON.stringify({ courses: COURSES.map(id => ({ id, name: id, lessons: 4 })) }));
  for (const id of COURSES) {
    fs.mkdirSync(path.join(www, id, 'icons'), { recursive: true });
    fs.writeFileSync(path.join(www, id, 'index.html'), `<title>${id}</title>`);
    fs.writeFileSync(path.join(www, id, 'content.js'), 'window.COURSE={}');
    fs.writeFileSync(path.join(www, id, 'sw.js'), '/* sw */');
    fs.writeFileSync(path.join(www, id, 'manifest.webmanifest'), '{}');
    fs.writeFileSync(path.join(www, id, 'icons', 'icon-192.png'), 'png');
  }
  return www;
}

// ---------------------------------------------------------------- the server under test
export async function startServer({ env = {}, dataDir, webRoot } = {}) {
  const port = await freePort();
  const www = webRoot || makeSite();
  const data = dataDir || fs.mkdtempSync(path.join(os.tmpdir(), 'bootcamp-data-'));
  const base = `http://127.0.0.1:${port}`;
  const procEnv = { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port), WEB_ROOT: www, DATA_DIR: data, PUBLIC_URL: base,
    TRUST_PROXY: 'loopback', SESSION_SECRET: 'x'.repeat(40), AUTH_DISABLED: '', ALLOW_SIGNUP: '', ...env };
  let output = '';
  const start = async () => {
    const child = spawn(process.execPath, [SERVER], { env: procEnv, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', d => { output += d; }); child.stderr.on('data', d => { output += d; });
    for (let i = 0; i < 60; i++) { try { if ((await fetch(`${base}/healthz`)).ok) return child; } catch { /* starting */ } await sleep(100); }
    child.kill(); throw new Error(`server did not start: ${output}`);
  };
  let child = await start();
  return {
    base, data, www, output: () => output, child: () => child,
    /** runs server/users-cli.js against this server's DATA_DIR; returns its output (throws on a non-zero exit) */
    cli: (...args) => execFileSync(process.execPath, [CLI, ...args], { env: { ...process.env, DATA_DIR: data }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
    restart: async () => { child.kill('SIGTERM'); await new Promise(r => child.once('exit', r)); child = await start(); },
    stop: () => { child.kill('SIGTERM'); if (!webRoot) fs.rmSync(www, { recursive: true, force: true }); },
  };
}

/** Starts the server with this environment and expects it to refuse: resolves with its exit code and output. */
export function refusesToStart(env) {
  return new Promise(resolve => {
    const www = makeSite();
    const child = spawn(process.execPath, [SERVER], { env: { ...process.env, PORT: '0', HOST: '127.0.0.1', WEB_ROOT: www, DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'bootcamp-data-')), NODE_ENV: '', AUTH_DISABLED: '', SESSION_SECRET: '', PUBLIC_URL: '', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { out += d; });
    const timer = setTimeout(() => child.kill(), 5000);
    child.on('exit', code => { clearTimeout(timer); fs.rmSync(www, { recursive: true, force: true }); resolve({ code, out }); });
  });
}

// ---------------------------------------------------------------- a tiny browser: keeps cookies, signs in like the landing page
let nextIp = 1;
export function browser(base) {
  const jar = new Map();
  // each test browser is its own client address (the server trusts X-Forwarded-For from loopback), so the per-address
  // sign-in rate limit applies per browser, as it would for real people
  const ip = `10.0.${nextIp >> 8 & 255}.${nextIp++ & 255}`;
  const origin = new URL(base).origin;
  const store = res => { for (const c of res.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const [k, ...v] = kv.split('='); const val = v.join('='); if (val) jar.set(k, val); else jar.delete(k); } };
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const req = async (url, { method = 'GET', headers = {}, body } = {}) => {
    const res = await fetch(url.startsWith('http') ? url : base + url, { method, body, redirect: 'manual', headers: { 'X-Forwarded-For': ip, ...(jar.size ? { cookie: cookie() } : {}), ...headers } });
    store(res);
    return res;
  };
  /** what the landing page sends: JSON, from our own origin */
  const post = (url, data, headers = {}) => req(url, { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json', Origin: origin, ...headers } });
  return {
    jar, req, post,
    /** a course's sync API as that course's page calls it */
    sync: (method, { course = 'claude', headers = {}, body, path: p = 'api/sync' } = {}) => req(`/${course}/${p}`, { method, body, headers: { 'X-Bootcamp-Sync': '1', Origin: origin, ...headers } }),
    login: (username, password, { next, headers } = {}) => post('/api/auth/login', { username, password, next }, headers),
    signup: (username, password, { name, next, headers } = {}) => post('/api/auth/signup', { username, password, name, next }, headers),
  };
}

export const doc = (data = {}, { course = 'claude', v = 1 } = {}) => JSON.stringify({ app: `bootcamp/${course}`, v, updated: Date.now(), data: { completed: {}, highlights: [], ...data } });
