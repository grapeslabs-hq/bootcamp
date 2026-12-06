// Per-person, per-course progress documents, stored by Bootcamp itself under DATA_DIR.
//
//   DATA_DIR/progress/<sha256("bootcamp:" + account id)>/<course>.json
//
// The HTTP semantics the course client relies on (core/ui/src/sync-engine.js) are kept exactly: a strong ETag per
// document, If-None-Match (304 on GET, "*" = create only) and If-Match (412 when the document changed in between).
// All file operations are synchronous, so a check-then-write can never interleave with another request in this
// single-process server. Writes are atomic (temp file + rename) and private (mode 600).
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const COURSE_ID = /^[a-z][a-z0-9-]{0,30}$/;
const sha = s => createHash('sha256').update(s).digest('hex');
const etagOf = text => `"${sha(text).slice(0, 32)}"`;

/** Proxies may hand a conditional header back weakened (W/"…") or with an encoding suffix ("…-gzip"). */
export const normalizeEtag = v => String(v).trim().replace(/^W\//, '').replace(/-(gzip|br|deflate|zstd)"$/, '"');
const matches = (header, etag) => String(header).split(',').map(normalizeEtag).some(t => t === '*' || t === etag);

export function createProgressStore({ dir, maxDocBytes = 4 * 1024 * 1024, quotaBytes = 20 * 1024 * 1024 }) {
  const root = path.join(dir, 'progress');
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  const userDir = sub => path.join(root, sha(`bootcamp:${sub}`));
  const fileOf = (sub, course) => {
    if (!COURSE_ID.test(course)) throw new Error(`bad course id ${course}`);
    return path.join(userDir(sub), `${course}.json`);
  };
  const read = file => { try { return fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
  const usedBytes = (sub, except) => {
    let n = 0;
    try { for (const f of fs.readdirSync(userDir(sub))) if (f.endsWith('.json') && f !== except) n += fs.statSync(path.join(userDir(sub), f)).size; } catch { /* none yet */ }
    return n;
  };

  return {
    maxDocBytes, quotaBytes,
    /** { status: 200, text, etag } | { status: 304, etag } | { status: 404 } */
    get(sub, course, { ifNoneMatch } = {}) {
      const text = read(fileOf(sub, course));
      if (text === null) return { status: 404 };
      const etag = etagOf(text);
      if (ifNoneMatch && matches(ifNoneMatch, etag)) return { status: 304, etag };
      return { status: 200, text, etag };
    },
    /** { status: 200|201, etag } | { status: 412 } | { status: 413, error } */
    put(sub, course, text, { ifMatch, ifNoneMatch } = {}) {
      const file = fileOf(sub, course);
      const current = read(file);
      const etag = current === null ? null : etagOf(current);
      if (ifNoneMatch && current !== null && matches(ifNoneMatch, etag)) return { status: 412 };
      if (ifMatch && (current === null || !matches(ifMatch, etag))) return { status: 412 };
      const bytes = Buffer.byteLength(text);
      if (bytes > maxDocBytes) return { status: 413, error: 'too_large' };
      if (usedBytes(sub, path.basename(file)) + bytes > quotaBytes) return { status: 413, error: 'quota_exceeded' };
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, text, { mode: 0o600 });
      fs.renameSync(tmp, file);
      return { status: current === null ? 201 : 200, etag: etagOf(text) };
    },
    /** true if something was deleted */
    delete(sub, course) {
      try { fs.unlinkSync(fileOf(sub, course)); return true; } catch (e) { if (e.code === 'ENOENT') return false; throw e; }
    },
    info(sub, course) {
      let file = null;
      try { const st = fs.statSync(fileOf(sub, course)); file = { size: st.size, modified: st.mtime.toISOString() }; } catch { /* none */ }
      return { used_bytes: usedBytes(sub), quota_bytes: quotaBytes, file };
    },
    /** The parsed `data` of a course document, or null (used for the landing page's progress summary). */
    data(sub, course) {
      const text = read(fileOf(sub, course));
      if (text === null) return null;
      try { return JSON.parse(text).data || null; } catch { return null; }
    },
  };
}
