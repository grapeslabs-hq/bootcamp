// End-to-end check of progress sync through the real UI: two isolated browsers ("devices") run the built Claude course
// against the real Bootcamp server, signing in through the landing page's form. macOS only (WebKit). Run: npm run e2e
import { spawn, execFileSync } from 'node:child_process';
import readline from 'node:readline';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { startServer, browser, sleep } from './helpers.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(HERE, '../../dist');
if (!fs.existsSync(path.join(DIST, 'claude', 'index.html'))) { console.error('Build the site first: npm run build'); process.exit(2); }
const bin = path.join(os.tmpdir(), 'cm-driver');
execFileSync('swiftc', ['-O', '-o', bin, path.join(HERE, 'driver.swift'), '-framework', 'Cocoa', '-framework', 'WebKit'], { stdio: 'inherit' });

const srv = await startServer({ webRoot: DIST });
const SIGNIN_URL = `${srv.base}/?next=${encodeURIComponent('/claude/')}#signin`;
const USER = 'learner', PASSWORD = 'e2e password 123';
// a third "device" that talks HTTP directly with its own session, to read and write the stored copy; it creates the account
const api = browser(srv.base); assert.equal((await api.signup(USER, PASSWORD)).status, 201);

const drv = spawn(bin, [], { stdio: ['pipe', 'pipe', 'inherit'] });
const waiting = new Map(); let seq = 0;
readline.createInterface({ input: drv.stdout }).on('line', l => { try { const m = JSON.parse(l); const w = waiting.get(m.id); if (w) { waiting.delete(m.id); m.ok ? w.res(m.result) : w.rej(new Error(String(m.result))); } } catch { /* ignore */ } });
const call = o => new Promise((res, rej) => { const id = ++seq; waiting.set(id, { res, rej }); drv.stdin.write(JSON.stringify({ id, ...o }) + '\n'); });
const device = name => ({
  name, ready: call({ op: 'new', dev: name }),
  load: async url => { await call({ op: 'new', dev: name }).catch(() => {}); return call({ op: 'load', dev: name, url }); },
  run: js => call({ op: 'eval', dev: name, js }),
  async waitFor(expr, ms = 15000) { const t = Date.now(); for (;;) { if (await this.run(`return !!(${expr})`)) return; if (Date.now() - t > ms) throw new Error(`[${name}] timeout waiting for: ${expr}`); await sleep(150); } },
  state: () => device.prototype ? null : null,
});
const A = device('A'), B = device('B');
await call({ op: 'new', dev: 'A' }); await call({ op: 'new', dev: 'B' });
const ST = `JSON.parse(localStorage.getItem('bootcamp:claude')||'{}')`;
const st = async d => d.run(`await new Promise(r => setTimeout(r, 700)); const s = ${ST}; return { completed: Object.keys(s.completed||{}).sort(), hl: (s.highlights||[]).map(h => h.color + ':' + h.lesson).sort(), notes: s.notes||{}, bookmarks: Object.keys(s.bookmarks||{}), quiz: Object.keys(s.quiz||{}).length, last: s.sync && s.sync.last, etag: s.sync && s.sync.etag }`);

let n = 0; const ok = m => console.log(`  ✓ ${++n}. ${m}`);
const open = async (d, hash, ready) => { await d.run(`location.hash = ${JSON.stringify(hash)}; return 1`); if (ready) await d.waitFor(ready); };
const syncNow = async d => {
  const before = (await st(d)).last || 0;
  await open(d, '#/settings', `document.getElementById('sync-now')`);
  await d.run(`document.getElementById('sync-now').click(); return 1`);
  await d.waitFor(`(${ST}).sync && (${ST}).sync.last > ${before}`);
};
const highlight = (d, idx, color) => d.run(`
  const ps = [...document.querySelectorAll('#lesson-body > p')].filter(p => p.firstChild && p.firstChild.nodeType === 3 && p.firstChild.length > 50);
  const p = ps[${idx}], t = p.firstChild, r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 40);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r); p.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  await new Promise(r => setTimeout(r, 120)); document.querySelector('#hl-toolbar [data-color=${color}]').click(); return 1`);
const completeLesson = async (d, id) => { await open(d, `#/lesson/${id}`, `document.getElementById('btn-complete')`); await d.run(`const b = document.getElementById('btn-complete'); if (!b.textContent.includes('Completed')) b.click(); return 1`); };
/** Opens the landing page, fills in the sign-in form like a person would, and waits to arrive in the course. */
const signIn = async d => {
  await d.load(SIGNIN_URL);
  await d.waitFor(`document.querySelector('[data-auth-form=signin]')`);
  await d.run(`const f = document.querySelector('[data-auth-form=signin]'); f.username.value = '${USER}'; f.password.value = '${PASSWORD}'; f.requestSubmit(); return 1`);
  await d.waitFor(`location.pathname === '/claude/' && document.getElementById('sync-status')`);
};
const storedDoc = async fn => {
  const g = await api.sync('GET'); const d = g.status === 200 ? await g.json() : null;
  if (!fn) return d;
  const next = fn(d || { app: 'bootcamp/claude', v: 1, data: {} });
  const p = await api.sync('PUT', { headers: g.headers.get('etag') ? { 'If-Match': g.headers.get('etag') } : { 'If-None-Match': '*' }, body: JSON.stringify(next) });
  assert.ok(p.status === 200 || p.status === 201, `PUT ${p.status}`);
};

try {
  console.log('Device A: sign in and study');
  await signIn(A);
  await A.waitFor(`document.getElementById('sync-status') && !document.getElementById('sync-status').classList.contains('hidden')`);
  await A.waitFor(`(${ST}).sync && (${ST}).sync.last > 0`); ok('A signs in on the landing page, lands in the course, and the first sync runs (nothing stored yet)');
  await completeLesson(A, 'cc-hooks');
  await A.run(`await new Promise(r => setTimeout(r, 300)); document.querySelector('.quiz-opt').click(); document.getElementById('btn-bookmark').click(); return 1`);
  await highlight(A, 0, 'green'); ok('A completes cc-hooks, answers a quiz question, bookmarks it and highlights text');
  await syncNow(A);
  let cloud = await storedDoc();
  assert.deepEqual(Object.keys(cloud.data.completed), ['cc-hooks']); assert.equal(cloud.data.highlights.length, 1); assert.equal(Object.keys(cloud.data.quiz).length, 1); assert.equal(Object.keys(cloud.data.bookmarks).length, 1);
  ok('the stored copy (read over HTTP by a third session) has the lesson, quiz answer, bookmark and highlight');

  if (process.env.SHOT_DIR) { await open(A, '#/settings', `document.getElementById('sync-line') && document.getElementById('sync-usage').textContent.includes('KB')`); await call({ op: 'shot', dev: 'A', path: path.join(process.env.SHOT_DIR, 'sync-settings.png') }); }

  console.log('Device B: a second browser picks it all up');
  await signIn(B);
  await B.waitFor(`(${ST}).completed && (${ST}).completed['cc-hooks']`);
  let b = await st(B);
  assert.deepEqual(b.completed, ['cc-hooks']); assert.equal(b.hl.length, 1); assert.equal(b.quiz, 1); assert.equal(b.bookmarks.length, 1);
  await B.run(`location.hash = '#/'; return 1`); await B.waitFor(`document.querySelector('.stat b') && document.body.innerText.includes('1 / 104')`);
  ok('B signs in and receives lesson, quiz, bookmark and highlight; its dashboard shows 1 / 104 completed');
  await open(B, '#/lesson/cc-hooks', `document.querySelector('#lesson-body mark.hl-green')`); ok('the highlight is painted in the lesson on B');
  await B.waitFor(`document.querySelector('.quiz-opt.correct, .quiz-opt.wrong')`); ok('B shows the quiz answer from A');

  console.log('Both devices change things at the same time');
  await completeLesson(A, 'cc-skills-commands');
  await open(A, '#/lesson/cc-skills-commands', `document.getElementById('lesson-notes')`);
  await A.run(`const t = document.getElementById('lesson-notes'); t.value = 'note from A'; t.dispatchEvent(new Event('input', { bubbles: true })); return 1`);
  await completeLesson(B, 'cc-subagents');
  await open(B, '#/lesson/cc-hooks', `document.getElementById('lesson-body').textContent.length > 500`); await highlight(B, 1, 'pink');
  await syncNow(A); await syncNow(B); await syncNow(A);
  for (const d of [A, B]) { const s = await st(d); assert.deepEqual(s.completed, ['cc-hooks', 'cc-skills-commands', 'cc-subagents'], `${d.name} completed`); assert.equal(s.hl.length, 2, `${d.name} highlights`); assert.equal(s.notes['cc-skills-commands'], 'note from A'); }
  ok('lessons, highlights and notes from both devices are merged on both (nothing lost)');

  console.log('Deleting a highlight propagates');
  await open(A, '#/highlights', `document.querySelector('[data-del]')`);
  await A.run(`document.querySelector('[data-del]').click(); return 1`);
  assert.equal((await st(A)).hl.length, 1);
  await syncNow(A); await syncNow(B);
  assert.equal((await st(B)).hl.length, 1); ok('A deletes a highlight; after syncing, B no longer has it');

  console.log('Another session writes to the same copy');
  await storedDoc(d => { d.data.completed['api-first-call'] = Date.now(); d.data.visited = { ...(d.data.visited || {}), 'api-first-call': Date.now() + 5000 }; return d; });
  await syncNow(B);
  assert.ok((await st(B)).completed.includes('api-first-call')); ok('a lesson completed in another session shows up in the browser after the next sync');
  await syncNow(A); assert.ok((await st(A)).completed.includes('api-first-call')); ok('...and on the other browser too');

  const progress = await (await api.req('/api/progress')).json();
  assert.equal(progress.courses.claude.completed, 4); ok('the landing page summary counts the 4 completed lessons');
  const info = await (await api.sync('GET', { path: 'api/sync/info' })).json();
  console.log(`\nAll ${n} checks passed. Stored copy: ${info.file.size} bytes of ${(info.quota_bytes / 1048576)} MB.`);
} catch (e) {
  console.error('\nFAILED:', e.message); process.exitCode = 1;
} finally {
  await call({ op: 'quit' }).catch(() => {}); drv.kill(); srv.stop();
}
