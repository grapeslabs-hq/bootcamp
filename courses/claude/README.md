# ✳︎ Claude Mastery

**The complete, step-by-step course for mastering Claude: Claude Code, the Claude apps, large-scale Claude architecture, and every Claude certification.**

The first course on [Bootcamp](../../README.md), served at `/claude/` on every Bootcamp instance. This folder holds
its content: `course.json` (name, branding, texts), `syllabus.json`, the lessons (`<module>/NN-<lesson>.md`), the exam
banks (`exams/<CERT>.json`), `certs.json` and `icons/`. Authors follow [`AUTHORING.md`](AUTHORING.md).

> **Unofficial.** Claude Mastery is an independent learning project. It is not affiliated with or endorsed by Anthropic. "Claude" is a trademark of Anthropic. See [Accuracy and disclaimer](#accuracy-and-disclaimer).

Claude moves fast, and the knowledge you need is scattered: product docs, API references, engineering posts, exam guides. Claude Mastery turns it into one ordered path with **no repetition** (every topic is taught in exactly one lesson and linked from everywhere else), then makes sure it sticks with quizzes, spaced-repetition flashcards, highlights and timed mock exams for all four Claude certifications.

## What you will be able to do

| Goal | Where it is taught |
|---|---|
| **Be completely effective as a developer using the Claude Code CLI**: memory and `CLAUDE.md` design, plan mode, TDD and review workflows, worktrees, skills, subagents, hooks, MCP, plugins, permissions and sandboxing, headless mode, CI/CD, multi-agent workflows | *Claude Code Mastery* (29 lessons) |
| **Be fluent in the other Claude tools**: claude.ai, Projects, Artifacts, connectors, Skills, Cowork, Claude in Chrome, Office and Slack, admin and privacy | *Claude Apps Fluency* (8 lessons) |
| **Architect large-scale Claude applications**: Messages API, tool use, MCP servers, prompt caching and cost, agents and orchestration, evals (including **evals inside a Claude Code SDLC**), security and governance, **platform trade-offs** (Claude API vs Bedrock vs Vertex vs Foundry) and **build-option trade-offs** (raw API vs Tool Runner vs Agent SDK vs Managed Agents vs frameworks and gateways) | *Building on the Claude Platform* (45 lessons) |
| **Pass every Claude certification**: blueprints mapped lesson by lesson, scenario walk-throughs, hands-on labs, exam technique, and 293 original practice questions | *Certification Prep* (12 lessons) + the certification centre in the app |

## The course

| Track | Modules | Lessons | Study time | For |
|---|---|---|---|---|
| **Foundations** | 2 | 10 | ~5 h | Everyone: the mental model behind everything else |
| **Claude Apps Fluency** | 1 | 8 | ~4 h | Knowledge workers and the Associate exam |
| **Claude Code Mastery** | 6 | 29 | ~15 h | Developers using the Claude Code CLI |
| **Building on the Claude Platform** | 9 | 45 | ~30 h | Developers and architects building with Claude |
| **Certification Prep** | 5 | 12 | ~11 h | All four certification exams |

**104 lessons · 23 modules · ~65 hours · ~295,000 words · 165 diagrams · 559 lesson quiz questions · 958 flashcards · 293 exam-style questions.**

Every lesson has a "why it matters" opening, deep content with realistic code, `exam focus` callouts that name what the exams tend to test and the usual distractor, key takeaways, a quiz and flashcards. Lessons are tagged with the certification domains they prepare you for.

<details>
<summary><b>Full course outline</b> (click to expand)</summary>

### Foundations (10 lessons)

How Claude works and how to communicate with it. Everything else builds on this.

| Module | Lessons | Covers |
|---|---|---|
| 🧠 **How Claude Works** | 5 | LLMs from first principles · The Claude model family · Thinking, effort and speed — the concepts · Capabilities, limitations and failure modes · AI Fluency: the 4D framework |
| ✍️ **Prompt & Context Engineering** | 5 | Core prompting principles · Structure: system prompts, roles and XML · Few-shot examples done right · Reasoning and output control · Prompt chaining and context engineering |

### Claude Apps Fluency (8 lessons)

Be a power user of claude.ai, the desktop & mobile apps, Cowork, Chrome, Office and Slack integrations.

| Module | Lessons | Covers |
|---|---|---|
| 💬 **Claude Apps & Workspace Tools** | 8 | claude.ai essentials · Projects, knowledge and memory · Artifacts and published pages · Connectors, extensions and Skills in the apps · Cowork, Claude in Chrome and computer use · Claude in Office, Slack and on mobile · Team & Enterprise administration and privacy · Choosing the right Claude surface |

### Claude Code Mastery (29 lessons)

From first session to running fleets of agents in CI. Become completely effective with the Claude Code CLI.

| Module | Lessons | Covers |
|---|---|---|
| ⌨️ **Claude Code Fundamentals** | 6 | Install, authenticate and pick a surface · The interactive interface · Built-in slash commands tour · Models, effort, fast mode and permission modes · Sessions, context window and cost · Built-in tools Claude uses |
| 📚 **Memory & Project Context** | 3 | CLAUDE.md hierarchy and design · Path-scoped rules and auto memory · Prompting Claude Code effectively |
| 🔁 **Core Development Workflows** | 6 | Explore → Plan → Code → Commit · Test-driven and iterative refinement · Understanding large and unfamiliar codebases · Git, GitHub and code review · Parallel work: worktrees and multiple sessions · Debugging, refactoring and migrations |
| 🧩 **Extending Claude Code** | 6 | Skills and custom slash commands · Subagents · Hooks: deterministic control · MCP servers in Claude Code · Plugins and marketplaces · Output styles, status line and keybindings |
| 🛡️ **Configuration, Permissions & Security** | 3 | Settings hierarchy · Permissions and sandboxing · Security model and enterprise deployment |
| 🚀 **Automation, CI/CD & Scale** | 5 | Headless mode and scripting · Claude Code in CI/CD · PR babysitting, loops and schedules · Multi-agent workflows in Claude Code · From Claude Code to the Agent SDK |

### Building on the Claude Platform (45 lessons)

Architect and ship large-scale Claude applications: API, tools, MCP, agents, evals, security and enterprise architecture.

| Module | Lessons | Covers |
|---|---|---|
| 🔌 **Messages API Fundamentals** | 5 | Your first calls: SDKs, auth and the request shape · Conversations, roles and statelessness · Streaming · Errors, retries, rate limits and stop reasons · Models API, token counting and pricing math |
| 🎛️ **Model Features & Multimodality** | 4 | Adaptive thinking, effort and task budgets (API) · Structured outputs and JSON · Vision, PDFs, Files API and citations · Advanced request controls |
| 🛠️ **Tool Use Deep Dive** | 5 | How tool use works · Designing great tools · Tool Runner and the manual agent loop · Server tools: web search, web fetch, code execution · Tool search, programmatic calling, memory, computer use, advisor |
| 🔗 **Model Context Protocol** | 4 | MCP architecture and primitives · Building MCP servers · Advanced MCP: remote servers, auth and production · Integrating MCP everywhere |
| ⚡ **Context, Caching & Cost Engineering** | 5 | Prompt caching in depth · Message Batches · Managing long context: compaction, editing, threads, memory · Retrieval and knowledge systems · Cost and latency optimization |
| 🤖 **Agents & Orchestration** | 7 | Workflows vs agents: the building blocks · Designing the agent loop · The Claude Agent SDK · Claude Managed Agents · Multi-agent architecture · Reliability: errors, escalation and provenance · Agent Skills as an architecture primitive |
| 📏 **Evaluation, Testing & Observability** | 5 | Success criteria and eval design · Grading: code, models and humans · Hill-climbing and regression testing · Observability and debugging in production · Evals in a Claude Code–based SDLC |
| 🔐 **Security, Safety & Governance** | 4 | Prompt injection and untrusted content · Guardrails and safe application design · Secrets, data privacy and compliance · Organizational governance |
| 🏛️ **Enterprise Architecture & Lifecycle** | 6 | Deployment platforms and their trade-offs · How to build: SDKs, harnesses, frameworks and gateways compared · Reference architectures · Enterprise integration patterns · Lifecycle: migrations, rollout and operations · Stakeholders, ROI and enablement |

### Certification Prep (12 lessons)

Targeted review, exam strategy and practice exams for every Claude certification.

| Module | Lessons | Covers |
|---|---|---|
| 🎓 **Certification Strategy** | 2 | The Claude certification landscape · Exam technique for scenario-based questions |
| 🟢 **Associate — Foundations (CCAO-F)** | 2 | CCAO-F blueprint and review map · CCAO-F scenario drills |
| 🔵 **Developer — Foundations (CCDV-F)** | 2 | CCDV-F blueprint and review map · CCDV-F scenario drills |
| 🟣 **Architect — Foundations (CCAR-F)** | 4 | CCAR-F blueprint: every task statement · Scenario walk-throughs: support agent, code generation, research system · Scenario walk-throughs: dev productivity, CI, structured extraction · Hands-on preparation labs |
| 🟠 **Architect — Professional (CCAR-P)** | 2 | CCAR-P blueprint and review map · CCAR-P enterprise case studies |

</details>

## Certification coverage

Four proctored Claude certifications exist (delivered through Pearson, with Credly badges). Each lesson is tagged to the domains it prepares you for, and the app tracks your coverage and practice accuracy per domain.

| Certification | Audience | Exam | Domains (weight) | Questions here |
|---|---|---|---|---|
| **CCAO-F**<br>Associate — Foundations | Professionals who use Claude as a productivity tool (no coding required). | 70 items (60 scored) from Dec 7 2026 · 120 min · scaled 720/1000 | AI & Claude fundamentals; Prompting & communication; Product & feature selection; Workflows & integration; Evaluating outputs; Responsible & safe use; Troubleshooting & optimization | 60 |
| **CCDV-F**<br>Developer — Foundations | Engineers building applications with the Claude API, tool use and agents. | 70 items (60 scored) from Dec 7 2026 · 120 min · scaled 720/1000 | Applications & Integration (20%); Agents & Workflows (17%); Prompt & Context Engineering (15%); Model Selection & Optimization (12%); Eval, Testing & Debugging (10%); Tools & MCP (10%); Claude Code (8%); Security & Safety (8%) | 70 |
| **CCAR-F**<br>Architect — Foundations | Solution architects designing and building agent systems with Claude. | 60 scenario-based questions (4 of 6 scenarios) · 120 min · scaled 720/1000 | Agentic Architecture & Orchestration (27%); Tool Design & MCP Integration (18%); Claude Code Configuration & Workflows (20%); Prompt Engineering & Structured Output (20%); Context Management & Reliability (15%) | 93 |
| **CCAR-P**<br>Architect — Professional | Senior architects delivering Claude at enterprise scale. | 63 → 70 items from Dec 7 2026 · 120 min · scaled 720/1000 | Solution Design & Architecture (17%); Models, Prompting & Context Engineering (13%); Integration (19%); Evaluation, Testing & Optimisation (16%); Governance, Safety & Risk (14%); Stakeholder Communication & Lifecycle (14%); Developer Productivity & Enablement (7%) | 70 |

The CCAR-F blueprint is built from Anthropic's official exam guide (all 30 task statements, the six official scenarios, the preparation labs). For the other exams, official guides are not public, so their blueprints come from consistent third-party sources and are flagged as such in the lessons. Several exams change on 7 December 2026; the lessons cover both versions. Always check the current guide on Anthropic's Partner Academy before booking.

## Accuracy and disclaimer

Claude changes quickly. Lessons were written and verified against the official documentation ([code.claude.com/docs](https://code.claude.com/docs), [platform.claude.com/docs](https://platform.claude.com/docs)) as of **November 2026**; where sources disagreed or something could not be verified, the lesson says so. Practice questions are original (none are copied from published exams) and were audited for correctness and answer-length bias. Exam information that comes from third-party sources is marked as such. Verify flags, prices, limits and exam details against the official pages, and check Anthropic's Partner Academy for the current exam guides, before relying on them.

## License

The course content (this folder: lessons, quizzes, flashcards, exam banks, syllabus and icons) is licensed under
[Creative Commons Attribution-NonCommercial-ShareAlike 4.0](../LICENSE): you may share and adapt it for
non-commercial purposes, with attribution, under the same license. The Bootcamp software is MIT-licensed
([LICENSE](../../LICENSE)).
