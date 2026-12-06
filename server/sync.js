// Progress sync API of one course, for the signed-in person (session cookie). Served under /<course>/:
//
//   GET    api/sync        the person's progress document for this course (ETag; If-None-Match -> 304; 404 if none yet)
//   PUT    api/sync        replace it (If-Match / If-None-Match: * for optimistic concurrency; 412 on conflict)
//   DELETE api/sync        delete the stored copy (the person's devices keep theirs)
//   GET    api/sync/info   { used_bytes, quota_bytes, file }
//
// The person is always the session's `sub`: nobody can name another person's document.
export const DOC_APP = course => `bootcamp/${course}`;
const JSON_HEADERS = { 'Content-Type': 'application/json' };

export function createSync({ store, send, publicOrigin, limiter }) {
  async function readBody(req, max) {
    const chunks = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > max) return null; chunks.push(c); }
    return Buffer.concat(chunks).toString('utf8');
  }
  const safeJson = t => { try { return JSON.parse(t); } catch { return null; } };

  /** `p` is the path below the course ("api/sync" or "api/sync/info"); `session` is the signed-in person. */
  return async function handle(req, res, { course, p, session }) {
    const m = req.method;
    const info = p === 'api/sync/info';
    if (!(p === 'api/sync' && ['GET', 'PUT', 'DELETE'].includes(m)) && !(info && m === 'GET')) return send(res, 405, { error: 'method not allowed' });

    // CSRF: the session is a cookie, so state-changing calls must come from our own page (custom header + same origin).
    if (m !== 'GET') {
      const origin = req.headers.origin;
      if (req.headers['x-bootcamp-sync'] !== '1' || (origin && origin !== publicOrigin)) return send(res, 403, { error: 'forbidden' });
    }
    if (limiter(`sync:${session.sub}`, 240)) return send(res, 429, { error: 'too_many_requests' });

    const sub = session.sub;
    if (info) return send(res, 200, store.info(sub, course));
    if (m === 'GET') {
      const r = store.get(sub, course, { ifNoneMatch: req.headers['if-none-match'] });
      if (r.status === 200) return send(res, 200, r.text, { ...JSON_HEADERS, ETag: r.etag });
      if (r.status === 304) { res.writeHead(304, { ETag: r.etag, 'Cache-Control': 'no-store' }); return res.end(); }
      return send(res, 404, { error: 'not_found' });
    }
    if (m === 'DELETE') { store.delete(sub, course); res.writeHead(204, { 'Cache-Control': 'no-store' }); return res.end(); }

    // PUT: validate the document, then store it under the caller's concurrency conditions
    const text = await readBody(req, store.maxDocBytes);
    if (text === null) return send(res, 413, { error: 'too_large' });
    const doc = safeJson(text);
    if (!doc || doc.app !== DOC_APP(course) || typeof doc.v !== 'number' || typeof doc.data !== 'object' || !doc.data || Array.isArray(doc.data)) return send(res, 400, { error: 'bad_document' });
    const r = store.put(sub, course, text, { ifMatch: req.headers['if-match'], ifNoneMatch: req.headers['if-none-match'] });
    if (r.status === 200 || r.status === 201) return send(res, r.status, { ok: true }, { ETag: r.etag });
    if (r.status === 412) return send(res, 412, { error: 'precondition_failed' });
    return send(res, 413, { error: r.error, quota_bytes: store.quotaBytes });
  };
}
