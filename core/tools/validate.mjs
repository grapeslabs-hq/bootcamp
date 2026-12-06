// Validates every course (courses/<id>/): course.json, lesson markdown files and exam JSON banks.
// Usage: node core/tools/validate.mjs [files...]   (no args = every course; files are checked against their course)
import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const COURSES = path.join(root, 'courses');
// Course ids become the first path segment (/<id>/), so they must not shadow the site's own paths.
const RESERVED = new Set(['api', 'login', 'healthz', 'icons', 'landing', 'site', 'index', 'favicon', 'courses', 'staging', 'www', 'assets', 'static']);
const COURSE_KEYS = ['id', 'name', 'mark', 'tagline', 'summary', 'intro', 'themeColor', 'background'];

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
}

let errors = 0, warnings = 0, checked = 0;
const err = (f, m) => { errors++; console.log(`ERROR ${path.relative(root, f)}: ${m}`); };
const warn = (f, m) => { warnings++; console.log(`warn  ${path.relative(root, f)}: ${m}`); };

function checkQuestion(f, q, label) {
  if (typeof q.q !== 'string' || !q.q) err(f, `${label}: missing q`);
  if (!Array.isArray(q.options) || q.options.length !== 4) err(f, `${label}: needs exactly 4 options`);
  if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) err(f, `${label}: answer must be 0-3`);
  if (!q.explain) warn(f, `${label}: missing explain`);
}

const courseIds = fs.readdirSync(COURSES, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort();
const argFiles = process.argv.slice(2).map(f => path.resolve(f));
for (const f of argFiles) if (!f.startsWith(COURSES + path.sep)) err(f, 'not inside courses/<id>/');
for (const id of courseIds) {
  const dir = path.join(COURSES, id);
  const files = argFiles.length ? argFiles.filter(f => f.startsWith(dir + path.sep)) : null;
  if (files && !files.length) continue;
  validateCourse(id, dir, files);
}
if (!courseIds.length) err(COURSES, 'no courses');

function validateCourse(courseId, dir, only) {
const cj = path.join(dir, 'course.json');
let meta = {};
try { meta = JSON.parse(fs.readFileSync(cj, 'utf8')); } catch (e) { err(cj, `missing or invalid: ${e.message}`); return; }
for (const k of COURSE_KEYS) if (typeof meta[k] !== 'string' || !meta[k]) err(cj, `missing ${k}`);
if (meta.id !== courseId) err(cj, `id must equal the folder name (${courseId})`);
if (!/^[a-z][a-z0-9-]{0,30}$/.test(courseId) || RESERVED.has(courseId)) err(cj, `course id ${courseId} is not allowed (lowercase, starts with a letter, not ${[...RESERVED].join('/')})`);
for (const icon of ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png']) if (!fs.existsSync(path.join(dir, 'icons', icon))) err(cj, `missing icons/${icon}`);

const syllabus = JSON.parse(fs.readFileSync(path.join(dir, 'syllabus.json'), 'utf8'));
const lessonIds = new Map();
for (const t of syllabus.tracks) for (const m of t.modules) m.lessons.forEach((l, i) => lessonIds.set(l.id, { module: m.id, order: i + 1 }));
let certs = [];
try { certs = JSON.parse(fs.readFileSync(path.join(dir, 'certs.json'), 'utf8')); } catch { /* a course may have no certifications */ }
// Tags are CERT:domain-key, or CERT:<task> where course.json certTagPatterns gives the task pattern (CCAR-F:3.2).
const CERT_KEYS = Object.fromEntries(certs.map(c => [c.id, c.domains.map(d => d.key)]));
const PATTERNS = Object.fromEntries(Object.entries(meta.certTagPatterns || {}).map(([k, v]) => [k, new RegExp(v)]));
function checkCertTag(f, tag) {
  const [cert, dom] = String(tag).split(':');
  if (!CERT_KEYS[cert]) return err(f, `unknown cert in tag ${tag}`);
  if (PATTERNS[cert]) { if (!PATTERNS[cert].test(dom || '') || !CERT_KEYS[cert].includes(dom.split('.')[0])) err(f, `bad ${cert} tag ${tag}`); return; }
  if (!CERT_KEYS[cert].includes(dom)) err(f, `unknown domain in tag ${tag}`);
}

const files = only || walk(dir).filter(f => /\.(md|json)$/.test(f) && !/syllabus|AUTHORING|README|certs\.json|course\.json/.test(f));
checked += files.length;
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  if (f.endsWith('.json')) {
    try {
      const bank = JSON.parse(src);
      if (!bank.cert || !Array.isArray(bank.questions)) err(f, 'exam bank needs cert and questions');
      const ids = new Set();
      (bank.questions || []).forEach((q, i) => {
        checkQuestion(f, q, `question ${q.id || i}`);
        if (ids.has(q.id)) err(f, `duplicate id ${q.id}`); ids.add(q.id);
      });
      console.log(`ok    ${path.relative(root, f)} (${bank.questions.length} questions)`);
    } catch (e) { err(f, 'invalid JSON: ' + e.message); }
    continue;
  }
  let fm;
  try { fm = matter(src); } catch (e) { err(f, 'frontmatter: ' + e.message); continue; }
  const d = fm.data;
  for (const k of ['id', 'title', 'minutes', 'level', 'summary']) if (d[k] === undefined) err(f, `frontmatter missing ${k}`);
  const info = lessonIds.get(d.id);
  if (!info) err(f, `id ${d.id} not in syllabus`);
  else {
    const expected = `${String(info.order).padStart(2, '0')}-${d.id}.md`;
    if (path.basename(f) !== expected || path.basename(path.dirname(f)) !== info.module)
      err(f, `should be courses/${courseId}/${info.module}/${expected}`);
  }
  (d.certs || []).forEach(t => checkCertTag(f, t));

  const body = fm.content;
  // fenced blocks
  const fence = /^(`{3,})(\w+)?([^\n]*)\n([\s\S]*?)^\1\s*$/gm;
  let m, quizzes = 0, cards = 0;
  while ((m = fence.exec(body))) {
    const lang = m[2];
    if (lang === 'quiz' || lang === 'flashcards') {
      try {
        const arr = JSON.parse(m[4]);
        if (!Array.isArray(arr)) throw new Error('not an array');
        if (lang === 'quiz') { quizzes += arr.length; arr.forEach((q, i) => checkQuestion(f, q, `quiz #${i + 1}`)); }
        else { cards += arr.length; arr.forEach((c, i) => { if (!c.front || !c.back) err(f, `flashcard #${i + 1} needs front/back`); }); }
      } catch (e) { err(f, `${lang} JSON invalid: ${e.message}`); }
    }
  }
  // callouts balanced
  const lines = body.split('\n'); let open = 0, inFence = false;
  for (const line of lines) {
    if (/^```/.test(line)) inFence = !inFence;
    if (inFence) continue;
    if (/^:::(note|tip|warning|exam|lab|key|pitfall)\b/.test(line)) open++;
    else if (/^:::\s*$/.test(line)) open--;
    else if (/^:::\w/.test(line)) err(f, `unknown callout: ${line}`);
  }
  if (open !== 0) err(f, `unbalanced ::: callouts (${open})`);
  // lesson links
  for (const [, id] of body.matchAll(/\]\(lesson:([\w-]+)\)/g)) if (!lessonIds.has(id)) err(f, `link to unknown lesson ${id}`);
  if (!quizzes) warn(f, 'no quiz');
  if (!cards) warn(f, 'no flashcards');
  const words = body.split(/\s+/).length;
  console.log(`ok    ${path.relative(root, f)} (${words} words, ${quizzes} quiz, ${cards} cards)`);
}
}
console.log(`\n${checked} files, ${errors} errors, ${warnings} warnings`);
process.exit(errors ? 1 : 0);
