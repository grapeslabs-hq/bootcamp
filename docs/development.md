# Development notes

How Bootcamp is put together, and the parts that are easy to break. For running it, see the [README](../README.md).

## Commands

```sh
npm ci                                   # once (marked, highlight.js, mermaid, gray-matter, esbuild)
npm run dev                              # build, then serve http://localhost:8080/ with sign-in disabled (AUTH_DISABLED=1)
npm run build                            # → dist/ (validates every course, builds each, adds the landing page)
npm test                                 # validate + node --test: core/tests (merge/engine) and server/tests (no network)
npm run e2e                              # macOS only: builds, then drives two WebKit "devices" through sign-in and sync
npm run validate                         # validate every course (course.json, lessons, exam banks)
node core/tools/validate.mjs courses/claude/m07-cc-extending/03-cc-hooks.md   # validate specific files
npm run bias                             # answer-length bias report for quizzes/exam banks
npm run users -- list                    # the account CLI (server/users-cli.js) against ./data
core/tools/screenshots.sh                # macOS only: regenerate docs/images and core/site/landing (needs cwebp) from a seeded state
```

`validate.mjs` is the content gate (`build-site.mjs` runs it and aborts on errors); `core/tools/build.mjs` exits
non-zero on broken quiz/flashcard JSON, `lesson:` links or unknown `{{placeholders}}`. UI changes can be checked
offscreen on macOS with `core/tools/snap.swift` (renders a built course folder, e.g. `dist/claude`, at a given route and
size, runs JS, saves a PNG, e.g. 390×844 for mobile). CSS transitions don't advance in its offscreen window.
`server/tests/driver.swift` (used by `npm run e2e`) can also load real URLs and take screenshots.

## Architecture

**One engine, many courses.** `core/tools/build-site.mjs <out>` validates, then for every `courses/<id>/course.json`
(sorted by `order`) runs `core/tools/build.mjs <out>/<id> --course courses/<id>`, copies the landing page
(`core/site`) to `<out>/`, writes the public catalog `<out>/courses.json` (from `course.json` + each build's
`summary.json`) and `<out>/VERSION` (`BUILD_VERSION`, else the git commit). `build.mjs` compiles one course (markdown →
HTML with marked + highlight.js), bundles `core/ui/src/*.js` into one classic-script `app.js` with esbuild, copies
`core/ui` and `core/web` (service worker) and the course's `icons/`, fills `{{id|name|mark|tagline|themeColor|background}}`
in `index.html` and `sw.js`, generates `manifest.webmanifest`, and writes:

- `content.js`: `window.COURSE` = `meta` (the course.json), syllabus, certs, lesson *metadata* (incl. quiz items), exam banks, flashcards;
- `lessons/<id>.<hash>.js`: one file per lesson calling `window.__lesson(id, {html, toc})`, loaded on demand;
- `search.<hash>.js`: `window.__search([[id, text]…])`, loaded on first search.

Hashed files are immutable (the server sends a one-year cache; the course's service worker caches them cache-first
and prunes unreferenced ones). Never put course-specific text in `core/`: it comes from `course.json`
(`intro`, `certsIntro`, `aboutNote`, …).

**Courses share one origin.** So everything per course is namespaced: localStorage key `bootcamp:<id>`, service
worker scope `/<id>/` with cache `bootcamp-<id>-v1` (it deletes only its own older caches), sync document
`app: "bootcamp/<id>"`, export file names. Course ids must not shadow site paths (`validate.mjs: RESERVED`).

**Platform abstraction** (`core/ui/src/platform.js`): `bridge(type, payload)` returns false on the web, which falls
back to localStorage, Blob downloads, file input and the Clipboard API; it is kept so a native shell could host the
same UI. `<html>` gets `is-web` and `is-touch` classes; mobile layout is the `@media (max-width: 860px)` block at the
end of `core/ui/app.css`. Relative URLs only inside a course (`api/me`, `api/sync`, `login`), so the same build works
at any `/<id>/`.

**UI modules** (`core/ui/src`): `main.js` (boot, view registration, global keys; hides Certifications when a course has
no certs) · `router.js` (hash routes `#/`, `#/lesson/<id>?hl=|q=|sec=`, `#/module/<id>`, `#/certs`, `#/cert/<CERT>`,
`#/exam/<CERT>/<full|quick|domain|missed>[/<domain>]`, `#/review`, `#/highlights`, `#/settings`; `current.token` lets
async views detect navigation) · `state.js` (single persisted `state` object, schema `version` + migrations) ·
`course.js` (index, lazy loaders, `shuffleQ`, `domainOfTag`) · `highlights.js` (engine + toolbar) · `widgets.js`
(quiz/flashcards/copy) · `views/*`. Things that are easy to break:

- **Stable IDs.** Quiz questions and flashcards get content-derived ids at build time (`<lesson>#q<sha1(question)[:8]>`, `<lesson>#c<sha1(front)[:8]>`, or an explicit `"id"` in the JSON). Stored answers/SRS schedules are keyed by these. Rewording a question gives it a new id (its old answer is dropped); add `"id"` with the old value to keep it. State v1 used positional ids; `state.js: migrate()` maps them.
- **Highlights** are text offsets + quote + 40-char prefix/suffix over the lesson's text nodes, *excluding* `.quiz, .flashcards, .diagram, figcaption` (`SKIP`). `locate()` re-anchors by quote and self-heals offsets; unresolvable ones get `detached: true` (shown in the lesson and on the highlights page, never deleted automatically).
- **Quiz/exam options are shuffled deterministically** per question (`shuffleQ`, seeded by question text); stored answers use the displayed index.
- **Cert tags**: `CERT:domain-key`, or a task number when `course.json: certTagPatterns` gives the pattern (Claude: `CCAR-F:3.2`, domain = the part before the dot).
- Mermaid is lazy-loaded (`loadMermaid()`) only when a lesson has diagrams. Mock exams use `examItems`/`examMinutes` from the course's `certs.json`.

**Landing page** (`core/site`: `index.html`, `site.js`, `site.css`, `landing/*.webp`): plain script (CSP `script-src
'self'`, no inline JS), reads `/api/session`, `/courses.json` and, signed in, `/api/progress`. Signed out: nav, hero
with a sticky sign-in card (sign-in, account creation while sign-up is open, first-account setup), animated stage,
product tour, features, how it works, your data, final call to action. Signed in: your courses, progress per course,
change password, sign out. `?next=/<course>/` comes from the server's redirects.

## Content

- Each course is `courses/<id>/`: `course.json` (identity, branding, texts; `id` = folder name), `syllabus.json`, lessons, `exams/`, `certs.json`, `icons/`, and its authoring spec.
- Claude Mastery: `courses/claude/syllabus.json` is the source of truth for tracks → modules → lessons and **topic ownership** (`covers`). The course rule is zero repetition: each topic is taught in exactly one lesson; others link with `[text](lesson:<id>)`.
- Lessons: `courses/<id>/<module-id>/NN-<lesson-id>.md`, where NN must equal the lesson's 1-based position in the syllabus (the validator enforces this; reordering means renaming files and editing the syllabus together).
- `courses/claude/AUTHORING.md` is the binding authoring spec: frontmatter (`id, title, minutes, level, certs, summary`), callouts `:::note|tip|warning|exam|lab|key|pitfall`, fenced ```` ```quiz ```` / ```` ```flashcards ```` blocks containing strict JSON (exactly 4 options, 0-based `answer`), ```` ```mermaid ```` diagrams, `title="file"` on code fences.
- Cert tags `CERT:domain` must name a domain key from the course's `certs.json` (domains + weights drive mock-exam composition and readiness).
- Exam banks: `courses/<id>/exams/<CERT>.json`. Keep the correct option from being systematically the longest or shortest (`npm run bias` should show roughly 20–35% each); never reference option letters in explanations, because options are shuffled.
- In mermaid `sequenceDiagram` messages a `;` ends the statement; use commas.
- `courses/*/exams/_*.txt` is git-ignored and never shipped: a place for official exam guide texts used as authoring references.
- Facts about Claude (models, API parameters, Claude Code flags) go stale fast; lessons were verified against code.claude.com/docs and platform.claude.com/docs as of 2026-11-29. Verify before changing them.

## Server (`server/`, zero npm dependencies)

- `index.js`: routes. Public: `/healthz`, `/` and the landing assets, `/courses.json`, `/api/session`, `POST /api/auth/login`, `POST /api/auth/signup` (while sign-up is open: `ALLOW_SIGNUP`, or no account exists yet), `/<course>/manifest.webmanifest`, `/<course>/icons/*`. Signed-in only: `/api/me`, `/api/progress` (per-course completed count for the landing page), `POST /api/account/password`, every other `/<course>/…` file, `/<course>/api/me`, `/<course>/api/sync[/info]`. `POST /api/logout` and `/<course>/api/logout` end the session. Anonymous HTML requests to a course get 302 to `/?next=/<course>/#signin`, others 401. `next` is only ever `/` or a known course (no open redirect).
- Sign-in, sign-up and password calls take JSON (`Content-Type: application/json`, which a cross-site form cannot send without a CORS preflight the server never grants) and, when the browser sends an `Origin`, it must be `PUBLIC_URL`'s. They are rate-limited per client address (30/min) and sign-in also per username (10/min).
- `users.js`: accounts in `DATA_DIR/users.json` (mode 600): random `id`, lowercase `username`, optional display `name`, scrypt hash (`scrypt$N$r$p$salt$key`), `created`, `passwordChanged`. Re-read when the file changes, so `users-cli.js` works while the server runs. A session is valid only while its account exists and it was created after the account's last password change.
- Cookie: `bootcamp_sid` (session, opaque random id), `HttpOnly; SameSite=Lax; Path=/`, named `__Host-bootcamp_sid` and `Secure` when the request is HTTPS according to a **trusted** proxy (`TRUST_PROXY`; `net.js` resolves host names every minute and trusts nothing that does not resolve). Only the name matching the scheme is read.
- `sessions.js`: server-side sessions under `DATA_DIR/sessions.enc`, AES-256-GCM with a key derived from `SESSION_SECRET`; holds the account id and the creation time.
- `progress.js` + `sync.js`: one document per person per course at `DATA_DIR/progress/<sha256("bootcamp:"+account id)>/<course>.json` (mode 600), strong ETags, `If-None-Match` (304 / `*` = create only), `If-Match` (412), 4 MB per document, `PROGRESS_QUOTA_MB` (20) per person. Sync calls that change data need `X-Bootcamp-Sync: 1` and the same origin (CSRF).
- Refuses to start with a `SESSION_SECRET` under 32 characters, with a `PUBLIC_URL` that has a path, or with `AUTH_DISABLED=1` when `NODE_ENV=production`. `SIGTERM` flushes sessions and exits.
- Makes no outbound connections; `server/tests` checks this both in the source and at runtime.

## Progress sync (client)

`sync-merge.js` (pure three-way merge over `SYNCED` fields; keys changed on one side win, a modification beats a delete, per-collection resolvers that must stay idempotent: later `at`/`modified` wins, notes concatenate once, activity takes max) and `sync-engine.js` (GET with If-None-Match → merge against `state.sync.base` → apply → PUT with If-Match, retry on 412; invariant: `base` is exactly the stored document at `etag`, advanced only after a successful no-op or PUT) are DOM-free and unit-tested. `sync.js` schedules (debounce 10 s, min gap 30 s, poll 90 s, online/visibility), applies results in place, guards account switches (`state.sync.sub`), and exposes Settings actions. Anything new that must sync has to be added to `SYNCED` and given a resolver; items need a timestamp (`at`/`modified`) when conflicts matter. Not synced on purpose: settings, scroll, `lastLesson` (derived from `visited`).
