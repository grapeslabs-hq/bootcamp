// Builds the whole Bootcamp site into one static folder that server/index.js serves:
//
//   <out>/index.html, site.css, site.js, favicon.svg, icons/, landing/   the landing page (core/site)
//   <out>/courses.json                                                  the public course catalog
//   <out>/<id>/                                                         each course (core/tools/build.mjs)
//   <out>/VERSION                                                       BUILD_VERSION, else the git commit
//
// Usage: node core/tools/build-site.mjs <out-dir>     (validates every course first; fails on any problem)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
if (!process.argv[2]) { console.error('usage: node core/tools/build-site.mjs <out-dir>'); process.exit(2); }
const OUT = path.resolve(process.argv[2]);
const node = (...args) => execFileSync(process.execPath, args, { cwd: root, stdio: 'inherit' });

try { execFileSync(process.execPath, ['core/tools/validate.mjs'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] }); }
catch { console.error('build-site: content validation failed (run: node core/tools/validate.mjs)'); process.exit(1); }

const coursesDir = path.join(root, 'courses');
const metas = fs.readdirSync(coursesDir, { withFileTypes: true }).filter(e => e.isDirectory() && fs.existsSync(path.join(coursesDir, e.name, 'course.json')))
  .map(e => JSON.parse(fs.readFileSync(path.join(coursesDir, e.name, 'course.json'), 'utf8')))
  .sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.id.localeCompare(b.id));

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.cpSync(path.join(root, 'core/site'), OUT, { recursive: true });

const catalog = [];
for (const m of metas) {
  try { node('core/tools/build.mjs', path.join(OUT, m.id), '--course', path.join(coursesDir, m.id)); }
  catch { console.error(`build-site: course ${m.id} failed to build`); process.exit(1); }
  const summary = JSON.parse(fs.readFileSync(path.join(OUT, m.id, 'summary.json'), 'utf8'));
  catalog.push({ id: m.id, name: m.name, mark: m.mark, color: m.themeColor, summary: m.summary, topics: m.topics || [], ...summary });
}
fs.writeFileSync(path.join(OUT, 'courses.json'), JSON.stringify({ courses: catalog }, null, 1) + '\n');

let version = process.env.BUILD_VERSION || '';
if (!version) { try { version = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { version = 'dev'; } }
fs.writeFileSync(path.join(OUT, 'VERSION'), `${version}\n`);
console.log(`✓ Bootcamp site built in ${path.relative(process.cwd(), OUT) || '.'}: ${catalog.map(c => c.id).join(', ')} (version ${version})`);
