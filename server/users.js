// Bootcamp's own accounts: username + password, kept in one file under DATA_DIR (users.json, mode 600).
//
//   { "version": 1, "users": { "<id>": { id, username, name, hash, created, passwordChanged } } }
//
// Passwords are hashed with scrypt (node:crypto, OpenSSL; off the main thread) and a random salt per user; hashes are
// compared in constant time. The file is re-read whenever it changes on disk, so `server/users-cli.js` can add, reset
// or remove accounts while the server runs. An account's `id` (random, never reused) is the key of that person's
// progress; usernames are lowercase and match USERNAME.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, randomUUID, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';

export const USERNAME = /^[a-z0-9][a-z0-9._-]{1,31}$/;
export const MIN_PASSWORD = 10;
export const MAX_PASSWORD = 256;
// scrypt cost: N=2^15, r=8, p=1 (32 MB per hash). The stored format records the parameters, so they can change later.
const COST = { N: 32768, r: 8, p: 1 };
const KEYLEN = 32;
const scryptOpts = c => ({ N: c.N, r: c.r, p: c.p, maxmem: 256 * c.N * c.r });
const scryptAsync = (pw, salt, len, opts) => new Promise((res, rej) => scrypt(pw, salt, len, opts, (e, k) => (e ? rej(e) : res(k))));
const format = (salt, key) => `scrypt$${COST.N}$${COST.r}$${COST.p}$${salt.toString('base64url')}$${key.toString('base64url')}`;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  return format(salt, await scryptAsync(String(password).normalize('NFC'), salt, KEYLEN, scryptOpts(COST)));
}
export async function verifyPassword(password, stored) {
  const m = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([\w-]+)\$([\w-]+)$/.exec(String(stored || ''));
  if (!m) return false;
  const c = { N: Number(m[1]), r: Number(m[2]), p: Number(m[3]) };
  const expected = Buffer.from(m[5], 'base64url');
  const key = await scryptAsync(String(password).normalize('NFC'), Buffer.from(m[4], 'base64url'), expected.length, scryptOpts(c));
  return timingSafeEqual(key, expected);
}
// Checked against for unknown usernames too, so response times do not reveal which usernames exist.
const DUMMY = (() => { const salt = randomBytes(16); return format(salt, scryptSync(randomBytes(12).toString('hex'), salt, KEYLEN, scryptOpts(COST))); })();

/** Why a username or password is not acceptable, or null. */
export function checkUsername(u) {
  return USERNAME.test(String(u || '')) ? null : 'Usernames are 2 to 32 characters: lowercase letters, digits, dot, dash or underscore, starting with a letter or digit.';
}
export function checkPassword(p) {
  const s = String(p || '');
  if (s.length < MIN_PASSWORD) return `Passwords need at least ${MIN_PASSWORD} characters.`;
  if (s.length > MAX_PASSWORD) return `Passwords can have at most ${MAX_PASSWORD} characters.`;
  return null;
}
const cleanName = n => String(n || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80) || null;
const publicUser = u => u && { id: u.id, username: u.username, name: u.name, created: u.created, passwordChanged: u.passwordChanged };

export function createUserStore({ dir, now = Date.now }) {
  const file = path.join(dir, 'users.json');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  let users = {};
  let seen = null; // mtime + size of the file as last read

  function load() {
    let st = null;
    try { st = fs.statSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    const stamp = st ? `${st.mtimeMs}:${st.size}` : 'none';
    if (stamp === seen) return users;
    users = st ? (JSON.parse(fs.readFileSync(file, 'utf8')).users || {}) : {};
    seen = stamp;
    return users;
  }
  function save() {
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, users }, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, file);
    seen = null; load();
  }
  const byName = username => Object.values(load()).find(u => u.username === String(username || '').trim().toLowerCase()) || null;

  return {
    file,
    count: () => Object.keys(load()).length,
    list: () => Object.values(load()).map(publicUser).sort((a, b) => a.created - b.created),
    get: id => publicUser(load()[id] || null),
    find: username => publicUser(byName(username)),
    /** Creates an account; throws with a readable message when the username or password is not acceptable. */
    async create({ username, password, name = null }) {
      const u = String(username || '').trim().toLowerCase();
      const bad = checkUsername(u) || checkPassword(password);
      if (bad) throw new Error(bad);
      if (byName(u)) throw new Error('That username is taken.');
      const hash = await hashPassword(password);
      if (byName(u)) throw new Error('That username is taken.'); // created by someone else while hashing
      const id = randomUUID();
      users[id] = { id, username: u, name: cleanName(name), hash, created: now(), passwordChanged: now() };
      save();
      return publicUser(users[id]);
    },
    /** The account if the password is right, otherwise null (the same work either way). */
    async authenticate(username, password) {
      const u = byName(username);
      const ok = await verifyPassword(String(password || '').slice(0, MAX_PASSWORD), u ? u.hash : DUMMY);
      return ok && u ? publicUser(u) : null;
    },
    async setPassword(id, password) {
      const bad = checkPassword(password);
      if (bad) throw new Error(bad);
      if (!load()[id]) throw new Error('No such account.');
      const hash = await hashPassword(password);
      const u = load()[id];
      if (!u) throw new Error('No such account.');
      u.hash = hash; u.passwordChanged = now();
      save();
    },
    remove(id) { if (!load()[id]) return false; delete users[id]; save(); return true; },
  };
}
