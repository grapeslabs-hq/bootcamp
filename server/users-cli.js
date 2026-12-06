#!/usr/bin/env node
// Manage Bootcamp accounts from the command line (works while the server runs; it picks up changes at once).
//
//   node server/users-cli.js list
//   node server/users-cli.js add <username> [display name]     prints a generated password
//   node server/users-cli.js reset-password <username>         prints a new generated password; signs the person out
//   node server/users-cli.js remove <username> [--delete-progress]
//
// With Docker: docker compose exec bootcamp node server/users-cli.js <command> ...
// Reads DATA_DIR like the server (default: ./data next to the server folder; the image sets /data).
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createUserStore } from './users.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(HERE, '..', 'data'));
const users = createUserStore({ dir: DATA_DIR });
const [cmd, ...args] = process.argv.slice(2);
const newPassword = () => randomBytes(12).toString('base64url'); // 16 characters
const die = msg => { console.error(msg); process.exit(1); };
const need = u => users.find(u) || die(`No account named "${u}".`);
const when = ts => new Date(ts).toISOString().replace('T', ' ').slice(0, 16);

switch (cmd) {
  case 'list': {
    const all = users.list();
    if (!all.length) { console.log('No accounts yet.'); break; }
    for (const u of all) console.log(`${u.username.padEnd(24)} ${String(u.name || '').padEnd(28)} created ${when(u.created)}`);
    break;
  }
  case 'add': {
    const [username, ...name] = args;
    if (!username) die('Usage: users-cli.js add <username> [display name]');
    const password = newPassword();
    try { await users.create({ username, password, name: name.join(' ') || null }); } catch (e) { die(e.message); }
    console.log(`Created ${username.toLowerCase()}. Password: ${password}\nThey can change it after signing in (Change password on the home page).`);
    break;
  }
  case 'reset-password': {
    const u = need(args[0]);
    const password = newPassword();
    await users.setPassword(u.id, password);
    console.log(`New password for ${u.username}: ${password}\nTheir existing sessions have ended.`);
    break;
  }
  case 'remove': {
    const u = need(args[0]);
    users.remove(u.id);
    const dir = path.join(DATA_DIR, 'progress', createHash('sha256').update(`bootcamp:${u.id}`).digest('hex'));
    if (args.includes('--delete-progress')) { fs.rmSync(dir, { recursive: true, force: true }); console.log(`Removed ${u.username} and their progress.`); }
    else console.log(`Removed ${u.username}. Their sessions have ended; their progress stays in ${dir} (add --delete-progress to delete it).`);
    break;
  }
  default:
    console.log('Usage: users-cli.js list | add <username> [display name] | reset-password <username> | remove <username> [--delete-progress]');
    process.exit(cmd ? 1 : 0);
}
