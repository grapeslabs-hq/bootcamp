<div align="center">

# Bootcamp

**A self-hosted course platform for in-depth courses: long-form lessons, a quiz in every one, spaced-repetition flashcards and timed mock exams, with each person's progress synced across devices.**

[![Courses](https://img.shields.io/badge/courses-1-F2A65A?style=flat-square)](#courses)
[![Node](https://img.shields.io/badge/node-%E2%89%A520-5FA04E?style=flat-square&logo=node.js&logoColor=white)](#running-without-docker)
[![Docker](https://img.shields.io/badge/docker-compose-2496ED?style=flat-square&logo=docker&logoColor=white)](#quick-start)
[![License](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](#license)

[Quick start](#quick-start) · [Settings](#settings) · [Accounts](#accounts) · [Reverse proxy](#behind-a-reverse-proxy-with-https) · [Backups](#data-and-backups) · [Development](#development) · [Add a course](#adding-a-course)

<br>

<img src="docs/images/dashboard.png" alt="A Bootcamp course dashboard: progress ring, streak, flashcards due, learning tracks" width="900">

</div>

Bootcamp serves a landing page with the course catalog and each course as its own installable web app at its own
address (`/claude/`, `/aws/`, …). People sign in with an account on your instance, and their progress (completed
lessons, quiz answers, flashcard schedule, mock exams, highlights and notes) is saved per course and merged between
all their browsers and devices. A course is a folder of Markdown and JSON: the engine and UI are shared, so adding one
means writing content, not code. It ships with **Claude Mastery**, a 104-lesson course on Claude Code, the Claude
apps, building on the Claude Platform and the four Claude certifications.

The server is a single Node.js process with no runtime dependencies, keeps everything in one data folder, and makes
no outgoing network requests: no telemetry, no external sign-in, no CDN.

## Courses

| Course | Address | Size | What it covers |
|---|---|---|---|
| ✳︎ **[Claude Mastery](courses/claude/README.md)** | `/claude/` | 104 lessons, ~65 h, 958 flashcards, 852 practice questions | Claude Code, the Claude apps, building on the Claude Platform, and all four Claude certifications |

## Screenshots

<table>
<tr>
<td width="50%"><img src="docs/images/lesson.png" alt="A lesson in dark mode with a highlight, certification tags and a table of contents"><br><sub><b>Lessons</b>: highlights, notes, certification tags, scroll-spy table of contents</sub></td>
<td width="50%"><img src="docs/images/lesson-code.png" alt="Lesson code blocks with syntax highlighting and copy buttons"><br><sub><b>Real code</b>: syntax-highlighted and copyable</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/exam.png" alt="Practice exam question with a scenario, answer feedback and question navigator"><br><sub><b>Practice exams</b>: scenario-based questions with explanations</sub></td>
<td width="50%"><img src="docs/images/certs.png" alt="Certification page with readiness, practice modes and per-domain coverage"><br><sub><b>Certification centre</b>: readiness score, mock exams, domain drills, weak spots</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/flashcards.png" alt="Spaced-repetition flashcard review"><br><sub><b>Spaced repetition</b>: flashcards unlock as you complete lessons</sub></td>
<td width="50%" align="center"><img src="docs/images/mobile-dashboard.png" alt="Mobile dashboard" width="190">&nbsp;<img src="docs/images/mobile-lesson.png" alt="Mobile lesson with a highlight" width="190"><br><sub><b>Mobile</b>: responsive, installable, works offline</sub></td>
</tr>
</table>

## Features

**Learning**: rich lessons with syntax-highlighted code, Mermaid diagrams, callouts and a scroll-spy table of contents;
highlighting in four colours with notes, a highlights page with Markdown export, bookmarks; ⌘K full-text search;
light, dark and automatic themes.

**Practice**: a quiz in every lesson with explanations; flashcards with spaced repetition, unlocked as you complete
lessons; for courses with certifications, a readiness score, timed mock exams weighted like the real ones, quick
quizzes, domain drills and a weak-spot retry.

**Progress**: completion, module rings, streaks and an activity heatmap; progress synced to the person's account and
merged item by item, so nothing is lost when two devices change things at once; export and import of a backup file.

**Platform**: each course is an installable PWA that loads lessons on demand and works offline once downloaded.

## Quick start

Requires Docker with Compose.

```sh
git clone <this repository> bootcamp && cd bootcamp
cp .env.example .env
# edit .env: set SESSION_SECRET (openssl rand -base64 48) and, if it is not http://localhost:8080, PUBLIC_URL
docker compose up -d
```

Open http://localhost:8080 and **create the first account** right away: while no account exists, the sign-in card
offers to create one to whoever opens the page first. After that, sign-up is closed unless you set
`ALLOW_SIGNUP=true`, and you add people from the command line (see [Accounts](#accounts)).

`docker compose up -d` uses the published image (see `image:` in `compose.yml`). To build the image from your checkout
instead, run `docker compose up -d --build`.

Check that it is running with `curl http://localhost:8080/healthz`; `docker compose logs -f` shows the log.

## Settings

All settings are environment variables, read from `.env` (Compose passes it to the container; without Docker the
server reads `./.env` itself). `.env.example` lists every one with a comment.

| Variable | Default | Meaning |
|---|---|---|
| `SESSION_SECRET` | *(required)* | 32+ random characters (`openssl rand -base64 48`). Encrypts the session store. Changing it signs everyone out; accounts and progress are unaffected |
| `PUBLIC_URL` | `http://localhost:8080` | The address people open, with no path. Sign-in and saving progress are only accepted from this origin |
| `ALLOW_SIGNUP` | `false` | `true`: anyone who can open the site may create an account. The first account can always be created |
| `SESSION_DAYS` | `30` | How long a sign-in lasts |
| `PROGRESS_QUOTA_MB` | `20` | Stored progress per person, all courses together (one course's document is at most 4 MB) |
| `PORT` | `8080` | With Compose: the port on your machine. Without Docker: the port the server listens on |
| `TRUST_PROXY` | `loopback` | Whose `X-Forwarded-*` headers to trust: `loopback`, `private`, `never`, or the proxy's host names / IPs (see below) |
| `HOST` | `0.0.0.0` | Listen address (without Docker) |
| `DATA_DIR` | `./data` (`/data` in the image) | Where accounts, sessions and progress are stored |
| `WEB_ROOT` | `./dist` (`/app/dist` in the image) | The built site |
| `AUTH_DISABLED` | unset | `1` turns sign-in off for a local preview (`npm run dev`). Refused when `NODE_ENV=production`, which the image sets |

## Accounts

Accounts are a username and a password stored by Bootcamp itself. Passwords are hashed with scrypt; the browser only
ever holds an opaque session cookie (`HttpOnly`, `SameSite=Lax`, and `__Host-` + `Secure` over HTTPS).

- **The first account** is created from the sign-in card of a fresh instance (or with the command below).
- **Everyone else**: set `ALLOW_SIGNUP=true` to let people create their own accounts, or keep it off and create them:

  ```sh
  docker compose exec bootcamp node server/users-cli.js add alex "Alex Doe"   # prints a generated password
  docker compose exec bootcamp node server/users-cli.js list
  docker compose exec bootcamp node server/users-cli.js reset-password alex  # prints a new password, signs alex out
  docker compose exec bootcamp node server/users-cli.js remove alex          # keeps alex's progress; add --delete-progress to delete it
  ```

  Without Docker: `npm run users -- add alex`, and so on.
- **Changing a password**: signed in, open the home page and choose *Change password*. Every other device of that
  person is signed out.
- Sign-in attempts are rate-limited per address and per username.

Everyone who has an account can open every course. Each person's progress is private to them.

## Behind a reverse proxy with HTTPS

For anything beyond your own machine, put Bootcamp behind a reverse proxy that terminates HTTPS (Caddy, Traefik,
nginx, HAProxy, a tunnel, …) on its own host name, for example `bootcamp.example.com`. Bootcamp is served at the root
of that host name; it does not support being mounted under a path prefix.

1. Point the proxy at the container's port (8080) and have it pass `Host`, `X-Forwarded-For` and
   `X-Forwarded-Proto: https`. Most proxies do this by default.
2. Set `PUBLIC_URL=https://bootcamp.example.com`.
3. Set `TRUST_PROXY` to the proxy, so Bootcamp believes its `X-Forwarded-*` headers (and only its):
   - proxy in a container on the same Docker network: its container name, e.g. `TRUST_PROXY=caddy`;
   - proxy on the host, reaching Bootcamp through the published port: `TRUST_PROXY=private` (requests arrive from the
     Docker bridge address), and publish the port on localhost only (`"127.0.0.1:8080:8080"` in `compose.yml`) so
     nobody can bypass the proxy;
   - without Docker, with the proxy on the same machine: keep `loopback`.

With that, cookies get the `__Host-` prefix and `Secure`, and the per-address rate limits see real client addresses.
A minimal Caddy example, with Caddy in a container on the same network:

```
bootcamp.example.com {
	reverse_proxy bootcamp:8080
}
```

## Data and backups

Everything Bootcamp stores lives in the data folder (the `bootcamp-data` volume, mounted at `/data`):

| Path | Content |
|---|---|
| `users.json` | Accounts (usernames, display names, password hashes) |
| `sessions.enc` | Active sign-ins, encrypted with `SESSION_SECRET` |
| `progress/<hash>/<course>.json` | One progress document per person per course |

The courses themselves are part of the image, not the data. Every file is written atomically, with mode 600.

**Back up** (stopping the container gives a consistent copy; the files are small):

```sh
docker compose stop bootcamp
docker run --rm -v bootcamp_bootcamp-data:/data -v "$PWD":/backup alpine tar czf /backup/bootcamp-data.tgz -C /data .
docker compose start bootcamp
```

**Restore**:

```sh
docker compose stop bootcamp
docker run --rm -v bootcamp_bootcamp-data:/data -v "$PWD":/backup alpine sh -c 'rm -rf /data/* && tar xzf /backup/bootcamp-data.tgz -C /data && chown -R 1000:1000 /data'
docker compose start bootcamp
```

The volume is named `<project>_bootcamp-data`, where the project is the folder name by default; `docker volume ls`
shows it. Keep `.env` (at least `SESSION_SECRET`) with the backup if people should stay signed in after a restore.
People can also export each course's progress to a file from that course's Settings.

## Upgrading

```sh
git pull                                      # the latest compose.yml and .env.example
docker compose pull && docker compose up -d   # or, building it yourself: docker compose up -d --build
```

Data stays in the volume across upgrades. Progress survives content updates too: quiz answers and flashcards are keyed
by content-derived IDs, and highlights whose text changed are kept and flagged instead of disappearing.

## Running without Docker

Requires Node.js 20 or newer (the image uses Node 26).

```sh
npm ci
npm run build                     # validates every course and builds the site into dist/
cp .env.example .env              # set SESSION_SECRET and PUBLIC_URL
NODE_ENV=production npm start     # serves on PORT (8080); data in ./data
```

`npm ci` is only needed to build; the server itself uses no npm packages. Run it under any process supervisor
(systemd, launchd, …); it shuts down cleanly on `SIGTERM`.

## Development

```sh
npm ci
npm run dev        # build everything, then serve http://localhost:8080/ with sign-in disabled (local preview only)
npm test           # content validation (every course) + unit tests (sync merge and engine) + server tests
npm run build      # build into dist/
npm run e2e        # macOS only: two isolated WebKit browsers sign in and sync through the real UI and server
npm run bias       # answer-length bias report for quizzes and exam banks
```

How the build, the course UI, the server and progress sync fit together, and the parts that are easy to break:
[docs/development.md](docs/development.md).

### Repository layout

| Path | Purpose |
|---|---|
| `courses/<id>/` | **One course**: `course.json` (name, branding, texts), `syllabus.json`, lessons (`<module>/NN-<lesson>.md`), `exams/<CERT>.json`, `certs.json`, `icons/` |
| `core/ui/` | **Shared course UI**: `index.html` (templated per course), `app.css`, and `src/` (ES modules bundled by esbuild) |
| `core/web/` | Per-course PWA files (service worker; the manifest is generated from `course.json`) |
| `core/site/` | The landing page and course catalog (`/`) |
| `core/tools/` | `build-site.mjs`, `build.mjs`, `validate.mjs`, `bias.mjs`, and the screenshot tooling (`screenshots.sh`, macOS) |
| `core/tests/` | Unit tests for the sync merge and engine |
| `server/` | Node server: accounts (`users.js`, `users-cli.js`), sessions, progress store and sync API; `tests/` |

## Adding a course

1. Create `courses/<id>/` (lowercase id; it becomes the address `/<id>/`) with `course.json` (see
   `courses/claude/course.json`: `id`, `name`, `mark`, `tagline`, `summary`, `intro`, `themeColor`, `background`,
   optional `topics`, `certsIntro`, `aboutNote`, `certTagPatterns`, `order`), `syllabus.json`, the lessons, `icons/`
   (`icon-192.png`, `icon-512.png`, `apple-touch-icon.png`) and, if it has certifications, `certs.json` and `exams/`.
2. Follow an authoring spec such as [`courses/claude/AUTHORING.md`](courses/claude/AUTHORING.md). `npm run validate`
   checks every course.
3. `npm run build` (or `docker compose up -d --build`): the course appears on the landing page and at `/<id>/`.
   Progress is stored per course automatically.

## License

The software is released under the [MIT License](LICENSE).

The course content under [`courses/`](courses/) is licensed under
[Creative Commons Attribution-NonCommercial-ShareAlike 4.0](courses/LICENSE). Courses about third-party products are
independent and not endorsed by those vendors; Claude Mastery is not affiliated with Anthropic, and "Claude" is a
trademark of Anthropic (see [its disclaimer](courses/claude/README.md#accuracy-and-disclaimer)).
