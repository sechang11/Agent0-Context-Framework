# Changelog

All notable changes to **Agent0-Context-Framework** are documented here.

This file is **derived from `MANIFEST.json`** — the `changelog` array there is the source of truth. After editing the manifest, ask Claude Code to regenerate this file from those entries. Don't edit this file by hand; the next regeneration overwrites changes.

Versions are dated (`YYYY-MM-DD`). Multiple releases on the same day get a letter suffix (`2026-05-15a`, `2026-05-15b`).


## 2026-12-04

- **The task board.** *All specs* now opens on a **Board**: every feature a collapsible row, expanding into its `tasks.md` sections (the headings that directly group checkboxes — `## Phase 1`, or `### Part A` under `## Tasks`; a container heading with nothing of its own never shows), then its items as cards in **Backlog / In progress / Done**. Free-form bullets under `## Doing` / `## Next` join as dashed note cards; a spec with no checkboxes shows once, placed by its status. It reads every `tasks.md` live on each open and on tab focus — compute on read, so it can't go stale. Toolbar: *Active only*, *Show done*, a WIP limit, expand/collapse all. *List* keeps the old flat view.
- **Moving a card flips one byte.** Drag a card within its own section, or focus it and press ← →. The new `POST /__scaffold/task` reads `tasks.md` as bytes, checks the line still says exactly what the board read (409 and nothing written if not — the board re-reads), and replaces the single character between the brackets. Built for real files: 105 of 108 `tasks.md` files across adopting projects are CRLF and full of em-dashes, and every byte but one is left alone. Write-gated by `CANVAS_EDIT`, like the spec editor.
- **Jobs: what each conversation thread is doing.** A job is one thread's plan — numbered items in the order it will finish them — kept in `.github/jobs/<id>.md` and written only by the thread that owns it, so threads running in parallel never touch the same file. Items link to spec items (`brain-relocation › 1.2 Validate…`). The board shows a card per active job (thread, progress, what it's on now, the numbered plan on expand) and badges every item a job holds (`J2·3` = job 2, step 3). Job numbers are stable for life: J1 stays J1 after it finishes. Flags: an in-progress item **no** job claims (stale, or a thread not using jobs), an item claimed by two jobs, a job out of step with `tasks.md`, a job untouched for a day.
- **The job protocol** — new `.github/instructions/jobs.instructions.md`: work that changes code or specs gets a job; plan first; check other jobs before claiming an item; one item in progress per thread (parallelism comes from more threads, not more `[~]`); done means it works; edit only the box; pausing or dropping releases its `[~]`. Every reply ends with the same status block — what changed this turn (＋ Job added, ＋ Item added, ✓ Item complete, ✓ Job complete, ⏸, ✕) above the numbered plan (✓ ◐ ○), plus one line for the other running jobs — so you can follow a thread from its replies and every thread from the board.
- **Hardened in review.** Search reaches item text: a spec shows if any of its items match, and only the matching sections open, showing only matching cards (done ones included). A job link that could mean two items — duplicate text, a shared prefix, a short phrase that starts several items — is flagged *ambiguous* and left unlinked, never guessed, so a thread's badge can't land on the wrong card. Code fences close CommonMark-style (same character, at least as long), so a ```` block showing a ``` example doesn't count its checkboxes. A board re-read that began before a move can no longer undo it. Every toggle is keyboard-reachable (Enter / Space), and a card moved into hidden Done hands focus to that section's **✓ N done**. `tasks.md` files over 2 MB are skipped. Storage goes through a guard, so a browser that blocks it no longer crashes the panel. Protocol: an item added mid-job is inserted where it belongs with the queued items renumbered, and a thread keeps one active job.
- **Reaching existing projects.** `CLAUDE.md` belongs to the project, so a rule every session must read can't arrive by file sync alone. A new manifest list, `always_read`, and `/update-framework` now appends any listed file that's missing from `CLAUDE.md`'s `## Read first` list — append-only, like the command table — or asks where it goes if there's no such heading. `/standup` opens with a **Jobs** section. `.github/jobs/.gitignore` keeps job files local by default (a template, so deleting its `*` line to commit them sticks). The routes `/__scaffold/tasks`, `/jobs` and `/task` are documented in the scaffolding skill for in-app hosts; without them the board falls back to `FEATURE_TREE.json`, read-only.


## 2026-09-21

- **`canvas-server.cjs` now serves two pages**: `/` the canvas (the map) and **`/specs`** the spec editor — the same panel the in-app Scaffold uses, served as its own page. It exists for projects with **no HTML surface to inject into**: a PyQt or Tk desktop app, a CLI, an API-only service. Put it on a second monitor beside the app and you get the same simultaneity the in-app Scaffold gives a web app — one window over instead of one drawer over.
- **`scaffold.js` gained a standalone mode** (set by the shell page, not a separate build): no pill, no close button, the panel becomes a centred 1000px column filling the page, the default tab is *All specs*, and the first tab takes the picked node's name. There's no route to match, so you choose the node by hand — which is exactly what lets it work off the web. Otherwise the file is byte-identical between the two hosts: **one implementation of the editor, two delivery modes.**
- **Writes are off by default.** `/__scaffold/data` reports `editable:false` and every write returns 403 unless the server starts with `CANVAS_EDIT=1` — so putting the canvas online never makes your specs editable by whoever has the password. New `CANVAS_REPO` points at the repo root holding `.github/specs/` when the tree lives in a subfolder (e.g. `CANVAS_ROOT=./canvas`).
- Saving from `/specs` writes `requirements.md ## Constraints` and `design.md ## Flair` in one call and queues a `spec-edited` request for `/standup`. A `/cover`-ed node often has `verification.md` but no `requirements.md` — saving now creates it with a proper `# Requirements: {node}` heading. Verified end-to-end against ScreenHUD's real 6-node tree: auth 401s, read-only 403s on write, traversal 404s, and the edit round-trip lands on disk with `verification.md` byte-identical afterwards.


## 2026-09-03

- **New command `/grill`** — interrogate an idea **before** it becomes a spec. One question at a time, each carrying a **recommended answer** and a line on why it matters, walking the decision tree (scope → the cheaper alternative → the seam → invariants → data & contracts → failure modes → verification → sequencing) until every branch is resolved. The recommended answer is the load-bearing detail: it lets you say "yes, next" to what you don't care about and spend attention on what you do — which is what makes a thirty-question session survivable.
- **Grounded, not Socratic.** Phase 1 reads `copilot-instructions.md`, the architecture instructions, and `FEATURE_TREE.json` first, so questions name real nodes, real transitive-dependent counts, real recorded invariants, and real open bugs — *"`platform-token-wallet` owns balance writes and has 24 dependents; does this write balances or ask it to?"* rather than *"have you considered security?"*
- **The output is a durable decision record.** `.github/specs/{feature}/grill.md` holds the shape of it, every decision **with its reason** (including where Claude recommended otherwise), the invariants it establishes, explicit non-goals, and anything still open. **`/spec` now reads it first** and builds `requirements.md` from those decisions — established invariants become `## Constraints` carrying their reasons — instead of re-asking. When no `grill.md` exists and the work is large or touches money/auth/data, `/spec` offers to grill first.
- A spec directory holding only a `grill.md` is a valid outcome: the thinking was done and *"not yet"* was the decision. Flags: `--quick`, `--resume`, `--spec`. The interrogation pattern is adapted from [Matt Pocock's `grill-me` skill](https://claudemarketplaces.com/skills/mattpocock/skills/grill-me); in Agent0's vocabulary it's a command, since skills here are domain-knowledge packages.


## 2026-08-24

- **Scaffold editor rebuilt around a real syntax-highlighted Markdown editor.** The whole spec is now **one document** — `## MUST NEVER CHANGE` → invariants, `## CAN CHANGE` → flair, one bullet per item — instead of two separate line-lists. The highlighter is a `<pre>` sitting exactly under a transparent-text `<textarea>`, so typing stays completely native (no caret tricks, no lost undo history), and every font/padding/line-height metric is matched between the two layers so the colours can't drift off the text.
- **Toolbar:** S/M/L/XL type size (persisted), **copy** (the whole spec to the clipboard — pasting it into a Claude session is a first-class exit, not an afterthought), cancel, and save (also ⌘/Ctrl-S). Unsaved edits are guarded on tab change, node change, close, Esc, SPA navigation, and page unload. The drawer widens while editing.
- **One save writes both halves.** The save route accepts `{ node, invariants, flair }` and rewrites `requirements.md ## Constraints` and `design.md ## Flair` in the same call (the older `{ section, items }` form still works). `scaffold.js` owns the document grammar and sends plain arrays — the server never parses Markdown, keeping the bounded-writes safety property simple to audit.


## 2026-08-23

- **The Scaffold** — a fourth surface: in-app, dev-only **spec devtools**. New prebuilt overlay **`scaffold.js`** (self-contained, Shadow-DOM isolated, zero-dependency, ships at the repo root like `canvas.html`): a "⌂ Scaffold" pill on every page opens a drawer showing the **current page's node** from `FEATURE_TREE.json` — spec at a glance, plus two editable sections in ELI5 language with IDE-style syntax coloring: **Invariants** (the non-negotiables, from `requirements.md ## Constraints` — *rules this page must never break; Claude treats these as law*) and **Flair** (choices Claude made that were never specified, plus everything else non-invariant, saved to `design.md ## Flair` — *edit freely; nothing sacred here*). Also an all-specs browser (search, grouped by room) and a Requests tab.
- **No AI calls, ever:** panel buttons (Cover this page / Verify / Spec it / notes) append to `.github/scaffolding/requests.json` — a flag queue Claude reads at the next session. `/standup` gained a **Scaffold requests** section that surfaces the queue. Editor saves write only to the two owned spec sections (bounded, per the skill contract) and flag the change for review.
- New skill **`.github/skills/scaffolding/SKILL.md`** — the stack-agnostic contract (env gate `SCAFFOLD_PANEL=1`, 404 in production, three JSON routes, bounded writes, reversibility). New commands **`/install-scaffold`** (preflight → stack plan → confirm → wire → verify; the UI ships prebuilt so host wiring is ~60 lines) and **`/demolish-scaffold`** (inventory → preview-and-confirm → strike; data kept by default — the specs are the building, the scaffold comes down).
- Schema: nodes gained optional **`flair`** (array of strings, mirror of `invariants`); `/feature-tree` now emits it from `design.md ## Flair`.


## 2026-06-14m

- **New command `/standup`** — an instant, deterministic project digest printed in the terminal, computed straight from `FEATURE_TREE.json`: **In progress**, **Ready to pick up** (active nodes whose dependencies are all built/verified), **Needs attention** (open bugs + failing/partial checks, each with its blast radius), **Keystones** (most depended-on nodes, unverified ones flagged), **Dependency cycles** (Tarjan SCC), and **Coverage**. It's the in-chat twin of the canvas **Project pulse** button — the command-center as a session-start ritual you run without leaving the terminal. Supports an optional `{room}` scope and `--full` (no truncation). Read-only and offline; for AI-judged priorities with rationale, `/nextsteps` still writes `NEXT_STEPS.md`.
- **Why:** the canvas pulse lived only in the deployed web viewer, so "where do things stand / what's unblocked / what's on fire" meant leaving your editor to go visit a website. `/standup` brings that structural read to the terminal where you already work, closing the seam between the map and the coding loop.


## 2026-06-14l

- **Calmer-at-rest nodes with a hover pop** — at rest, nodes now sit at a slightly reduced opacity instead of all-bold-by-default; **hovering** a node brings it to full opacity with a bolder border (and reveals it even when dimmed by a selection). Selecting a node still dims the rest. The resting canvas reads quieter; attention follows the cursor.
- **Per-kind border style** — within a layer (same layer color) the **kind** is now visually distinct: page/service/schema/feature are solid-bordered, **component** and **endpoint** are dashed, **integration** is dotted. So page-vs-component and service-vs-endpoint are no longer color-identical at a glance.
- **Room navbar** — a scrollable strip of room chips above the graph; click a room to **jump the canvas to it** (pan/zoom to that room's nodes in Graph view, scroll to its header in Tree view). Fast navigation on large maps. Hidden when there's only one room.
- **Project pulse — two new sections.** **Keystones (most depended-on):** the top nodes by transitive dependents (blast radius), with **unverified** keystones flagged in warning color — a high-blast node with no verification is a single point of failure. **Dependency cycles:** real circular dependencies detected via a Tarjan strongly-connected-components pass — surfaces mutual entanglements that the layered layout silently flattens (no clean build/verify order). On TrillionGame this flagged an unverified Discord integration with 17 dependents and a previously-unknown 4-node leaderboard cycle.


## 2026-06-14k

- **Packed 2D arrangement** for big graphs — fixes the endless lateral scroll. Instead of all room swimlanes in **one row** (which got absurdly wide on large projects), the graph now (by default) makes each room a **compact box**, orders the boxes so the most cross-connected rooms sit next to each other (dependency-heavy rooms cluster), and packs them into a **2D grid**. On TrillionGame's 169-node map this turned a 16508×788 strip (21:1) into a ~3300×3300 square (1:1) — same nodes, ~5× less width. New **"Row | Packed"** toggle; Row restores the single-row swimlanes (still nice for a handful of rooms, with its global depth alignment). Works with the Rooms/Layers group toggle.


## 2026-06-14j

- **Project pulse** — a project-level companion to per-node next-steps. A **"Project pulse"** button (top-right of `canvas.html`) opens a computed, instant read of the whole project: **In progress** (in-progress nodes + their Doing items), **Ready to pick up** (active features whose dependencies are all built/verified — nothing blocking them — plus queued Next items), **Needs attention** (open bugs + failing/partial checkpoints, each annotated with how many nodes depend on it — its blast radius), and **Coverage** (spec'd/covered vs stub counts). Every item links to its node (clicking frames it). Deterministic/structural — no AI call; for AI-judged priorities, `/nextsteps` still writes `NEXT_STEPS.md`.


## 2026-06-14i

- **Selection UX** in `canvas.html`: (1) click a selected node a **second time to deselect** it — clears the highlight and hides the details panel (single-click toggle, debounced so it doesn't fight double-click-to-focus). (2) When **nothing is selected** (on load, or after deselecting), every node renders in the prominent "selected-ish" style (bolder border + faint ring) at full opacity — so the resting view is crisp and equal, and *selecting* a node is what dims the rest. The panel now follows selection: hidden when nothing's picked, opens when you click a node.


## 2026-06-14h

- `canvas.html`: the impact readout on node select now says "N **nodes** depend on it" instead of "N features" — accurate now that the map holds pages/schemas/services, not only features. (The count is **transitive** dependents: everything that relies on the node directly or through a chain.)


## 2026-06-14g

- **In-canvas glossary.** A **"? Glossary"** button (top-right of `canvas.html`) opens a reference panel defining every term the canvas uses — node, room, feature, layer, depends-on; the kinds (`page`/`component`/`endpoint`/`service`/`schema`/`integration`/`feature`) with their layer colors; the status dots (planned/built/in-progress/verified); the fidelity tiers (stub/cover/spec); the spec files; the detail-panel sections (checkpoints/board/invariants/surfaces); and the interactions (Tree vs Graph, Group Rooms/Layers, filters, click/double-click). Closes on the X, backdrop click, or Esc. Makes the canvas self-explaining.


## 2026-06-14f

- **Focus action for big graphs** in `canvas.html`: **double-click** a node (or click a dependency chip in the detail panel) to zoom/recenter so the node and its **direct links** are framed together — no scrolling across the whole canvas to find a far-away dependency. Single click still just selects + highlights (the view stays put). Helps when room swimlanes spread connected nodes far apart.


## 2026-06-14e

- **Group-by toggle** in `canvas.html`: switch between grouping by **Room** (domain swimlanes — default) and by **Layer** (Frontend / Backend / Data / External lanes, and the same headings in the Tree). Group-by-Layer is the "flat by type" view — the **Data** group is your whole table list, **Frontend** every page. Verified at 169 nodes.

- **Stub nodes** — the lightweight tier **between `/spec` and `/cover`.** New optional `.github/specs/_nodes.yml` lets you declare bare nodes (`id`/`kind`/`room`/`summary`/`depends_on`/`status`) with **no spec directory** — just "this exists, here's its layer and what it depends on." The three tiers: **stub** (declared topology, no code read) → **`/cover`** (code-derived verification snapshot) → **`/spec`** (full contract). Use stubs to map the long tail of an app cheaply so the canvas reflects the whole site; promote to cover/spec when it earns the detail. `/feature-tree` merges `_nodes.yml` nodes alongside specs (a spec dir with the same id supersedes its stub).


## 2026-06-14d

- **Layer-colored nodes.** `canvas.html` now shows frontend vs backend at a glance: the node's **status** is the dot (green/blue/amber/gray); the node's **layer** is the **border color** — frontend (`page`/`component`) = purple, backend (`endpoint`/`service`) = teal, data (`schema`) = amber, external = gray, feature (vertical slice) = neutral. The same color tints the tree kind-tag and the detail-panel layer label; a "border = layer" legend decodes it.

- **User-authored board items.** `tasks.md` (and any feature `.md`) can now carry free-form `## Doing` and `## Next` sections — plain bullets, no PR-sizing — that merge into the canvas board alongside the formal checkbox tasks. A place to queue "what I'm doing now" and "what's next" without writing formal tasks. `/feature-tree` merges both sources (deduped); the `_template/tasks.md` and `/spec` inline templates ship the stub sections.


## 2026-06-14c

- **Layers.** A room is a vertical **domain** (auth, trading, admin) that spans frontend + backend + data; the **layer** is the `kind`. Expanded the kind vocabulary to make layers explicit: `page`/`component` = frontend, `endpoint`/`service` = backend, `schema` = data, `integration` = external, `feature` = a vertical slice. `depends_on` is the cross-layer wiring — a `page` depends_on the endpoints/services it calls, which depend_on schemas. The canvas shows each node's layer in the detail panel; the kind filter toggles layers; the dependency graph + impact-highlight answer "which backend pieces serve which frontend pieces." (schema enum + `feature-tree.prompt` + `canvas.html`).

- **Invariants.** New optional `invariants` array on each node — the load-bearing rules that must not break, gathered by `/feature-tree` from `requirements.md` `## Constraints` (+ hard rules in `design.md`). `canvas.html` renders them in the detail panel.

- **Default rooms template.** `.github/specs/_rooms.yml` now ships a starter set of rooms common to most web apps (auth, data, billing, admin, dashboard, notifications, files, search, settings, onboarding, platform) plus an app-specific section to fill in. Scaffolding, not a straitjacket; the header documents the room = domain / kind = layer / depends_on = wiring model.


## 2026-06-14b

- `canvas.html`: the details panel now has a **draggable divider** — grab the handle between the canvas and the panel to widen it for reading or narrow it to give the graph more room. The graph re-fits live as you drag. Clamped 300–760px, hidden on narrow/stacked layouts. Pairs with the existing collapse toggle.


## 2026-06-14a

- `canvas.html` layout overhaul for using it as the primary view: full-bleed width (no `max-width`), the graph/tree pane fills the viewport height (`calc(100vh - 188px)`), and the right detail panel is now a fixed-width, independently-scrolling sidebar. Added a **"Hide details ›" / "‹ Show details"** toolbar toggle that collapses the panel so the canvas takes the full width; collapsing re-fits the graph to the new width. No change to the data or the graph itself.


## 2026-06-14

- `canvas-server.cjs` now binds `0.0.0.0` by default (was Node's default `::`), overridable via `HOST`. Fixes Railway / Render / Fly **"Application failed to respond"** — those platforms route to the container over IPv4 and expect the app on `0.0.0.0:$PORT`. Reminder for that error: it means the process isn't listening as expected — usual causes are (1) `CANVAS_PASSWORD` not set so the server exits on boot, (2) the deploy's Root Directory not pointing at the folder with `canvas.html` + `FEATURE_TREE.json`, or (3) the old `::` binding this release fixes.


## 2026-06-13

- Added `canvas-server.cjs` — a portable, **auth-gated** way to put the feature canvas **online** for any project, behind a password, **without touching the app**. Zero dependencies (Node built-ins only), so it runs on any Node host (Railway / Render / Fly / a VPS) or locally. It serves **only** `canvas.html` + `FEATURE_TREE.json` from an allowlist — app source, specs, and secrets are never exposed even though it runs in the project dir. Refuses to start without `CANVAS_PASSWORD`; HTTP Basic Auth on every request.

- Deploy model is plugin-style and stack-agnostic: the deployable unit is just three files together (`canvas-server.cjs` + `canvas.html` + the project's `FEATURE_TREE.json`), deployed as its **own** service. The same recipe works for every project regardless of its own stack (Vercel, Cloudflare, bare metal) — the app is untouched. Start command `node canvas-server.cjs`; set `CANVAS_PASSWORD`; the host's `PORT` is picked up automatically. Documented in `docs/feature-canvas.md` → "Put it online (auth-gated)".

- Security note baked into the docs: `FEATURE_TREE.json` is an internal map (endpoints, file paths, sometimes security details) — never host it on an open public URL; keep it auth-gated or sanitize first.


## 2026-06-12

- Added the feature canvas — a clickable visual map of every 'room' in the project, the features inside each, their verification checkpoints, and an ongoing done/doing/next board per feature. It answers at a glance: what exists, what's in flight, what's next, and what depends on what. The canvas is a READ-ONLY window onto the Markdown artifacts the framework already produces — agents own the data, you just look at it. No new system to hand-maintain.

- /feature-tree now emits FEATURE_TREE.json alongside FEATURE_TREE.md — one walk over .github/specs/, two projections. The Markdown is for humans/agents to read; the JSON is the machine-readable graph the canvas renders. It refreshes automatically wherever /feature-tree already runs (end of /spec, /cover, /verify), so it never drifts.

- Added .github/schemas/feature-tree.schema.json (the JSON contract), FEATURE_TREE.example.json (a complete worked example / schema-by-example), and canvas.html (a single self-contained, dependency-free viewer at the repo root — serve the folder over http to auto-load FEATURE_TREE.json, or just open canvas.html and drag your JSON onto it). See docs/feature-canvas.md.

- Introduced an OPTIONAL topology frontmatter block (kind / room / depends_on) that gives the graph its shape. Declared early in requirements.md and made canonical in verification.md (the one file both /verify and /cover always produce). All fields are optional and degrade gracefully: omit them and a feature still appears (kind=feature, ungrouped, no deps). The ONE genuinely new thing a project must capture for a real map is a stable id + parent (room) + dependsOn edges.

- Added .github/specs/_rooms.yml — an optional rooms registry (title/icon/order/summary). Absent → rooms are auto-derived from the distinct room values across features and titleized. It only adds polish that can't be inferred.

- tasks.md now uses checkbox state to drive the per-feature board: `- [ ]` = next, `- [~]` = doing, `- [x]` = done. Order is preserved (still one PR per task). Legacy numbered task lists still parse — every task counts as 'next'. Updated the _template/ files and the inline templates in /spec.

- Node status (planned / in-progress / built / verified) is DERIVED, not declared — from verification status, the task board, and what files exist. verification.md checkpoints (### CP-N + Last result) and ## Surfaces are rolled straight into each node. summary comes from requirements.md, the 'full version' detail from design.md ## Approach — neither is a new spec file, just a rollup.

- Updated the verification-engineer agent to write/carry the topology block (inferring room from surfaces and depends_on from design.md's affected-components, conservatively). Updated /spec, /verify, /feature-tree (both shim + prompt), MANIFEST, and CLAUDE.md. Adopted projects pick this up via /update-framework; their FEATURE_TREE.json appears on the next regen.

- canvas.html gained a second view: an auto-laid-out **dependency graph** alongside the rooms tree (shared detail panel + filters). The layered/Sugiyama layout is computed in vanilla JS — no layout library, still zero-dependency and offline-friendly. Foundations (schemas/integrations) sit at the bottom, features above, arrows point to dependencies. Pan/drag, wheel-zoom, +/−/fit. The payoff interaction: click a node to highlight everything that depends on it (with an "affected if changed" count) and everything it needs, dimming the rest — the "what breaks if I touch this?" question, visual. Filtering by kind drops a whole layer and its edges.

- Graph view: rooms now render as labelled **clusters** (swimlanes) — grouping and dependency flow in one picture, with depth rows aligned across lanes. And **bugs are pinned to their nodes**: the `bugs[]` array (node-referenced) shows as a red count badge on graph + tree nodes and a linked Bugs section in the detail panel. Both read from data already in `FEATURE_TREE.json` — no schema change.


## 2026-05-22

- /feature-tree expanded from feature-index to full project index. The regenerated FEATURE_TREE.md now covers: features (as before, with type/summary/status/file-links), bugs (grouped by open/in-progress/resolved-collapsed), themes (with mood + adoption marker), latest reports (PROGRESS_REPORT.md + NEXT_STEPS.md with freshness timestamps), and framework state (version + mode). Single-file TOC for everything the framework knows about the project.

- Each section only renders if it has content — projects with no bugs don't get an empty Bugs heading. Projects with no themes don't get an empty Themes heading. Reports section shows what's missing (with the command to generate it) rather than just omitting.

- Header summary line gives at-a-glance counts: framework version + mode, feature count by type, open bug count, theme count with adopted, last-report timestamps.

- Console summary after regeneration also expanded to show counts across all categories — not just features.

- Prompt + shim updated. File name stays FEATURE_TREE.md for backward compatibility (it's the right name even though it now covers more than features — the tree IS the project structure).

- Adopted projects pull the updated /feature-tree prompt via /update-framework. Their existing FEATURE_TREE.md files get the expanded format on next regen (which happens automatically after the next /spec, /cover, /verify, or manual /feature-tree).


## 2026-05-21b

- Status-line script now always shows the mode explicitly. Previously: solo-mode projects showed `Agent0 v{version} (solo)`, review-mode projects showed just `Agent0 v{version}` with review-as-implied. New behavior: review-mode projects show `Agent0 v{version} (review)` — both modes annotated, no implied state, no ambiguity.

- User-facing change is small (one extra `(review)` tag in the status line when the project is in default mode) but eliminates the 'is this project in solo or review?' guess that the implied-default required.

- Updated scripts/statusline.sh + docs/getting-started.md FAQ examples to reflect the new format. Users who already have ~/.agent0/statusline.sh installed need to re-copy the script (or run /update-framework then re-copy) to pick up the change.


## 2026-05-21a

- Added .github/instructions/style.instructions.md — the 'drift register.' A project-specific file that captures concrete style/lint rules agents have drifted on, written specifically enough that the next agent avoids the trap. Different from architecture.instructions.md (system invariants) and testing.instructions.md (test standards) — this is the long tail of strict-mode lint rules (prefer-nullish-coalescing, array-type, consistent-type-imports, etc.) that bite per-push without being load-bearing architecturally.

- Template includes a 'how to maintain this file' section: when a push fails a lint rule, add a row with the rule name, what the agent did wrong, what to do instead, and an example. Goal: the register becomes the project's accumulated 'lessons we keep learning' — and stops being one we keep relearning.

- Updated CLAUDE.md glob → instructions map to include the new file ('Source code' rows now load both architecture.instructions.md and style.instructions.md when editing source files).

- Updated software-engineer.agent.md to read style.instructions.md as step 2 of 'Before writing code' (before sibling-file inspection — drift register first, established patterns second). Also added a post-write step: run the project's linter on touched files if known, and flag anything unresolved instead of returning silently.

- Distributed as 'template' class — adopted projects get the file via /update-framework (since it's a new file that doesn't exist locally), then fill in their own drift register. Existing software-engineer.agent.md files in adopted projects WON'T pick up the new pre-write step automatically because they're also template class — known framework gap (template-class updates don't propagate). For adopted projects: manually copy the 'Before writing code' update from this version, or re-run /adopt-framework.

- Phase A of the multi-agent style-drift mitigation discussed in the workflow guide. Phase B (a /conform slash command that runs lint --fix + typecheck + reports remaining issues) is the natural follow-up if Phase A's drift register isn't enough on its own.


## 2026-05-21

- Added docs/workflow-guide.md — the lifecycle-oriented how-to-use guide the framework needed. Distinct from getting-started.md (which is reference: what each thing is, where files live), the workflow guide is opinionated lifecycle: what to do, when, in what order, and why. Covers: the five categories of work, first-30-minutes setup, daily rhythm, weekly rhythm, a full feature lifecycle example (password-reset, end to end with every step), common workflows by goal, anti-patterns to avoid, signs you're getting the most out of the framework, and an honest 'what's missing' section with proposed additions.

- Distributed via the manifest as additive — adopted projects get a local copy via /update-framework. Linked from docs/README.md and docs/getting-started.md.

- The 'what's missing' section calls out real gaps the framework has surfaced through use: no /morning or /since-last-visit startup commands, no /build-feature orchestrator, no /tutorial walkthrough for newbies, underused @code-reviewer/@security-reviewer in daily flow, Stage 3 web debug panel unproven in real projects, theme cross-project sharing untested, template-class updates don't propagate. These are explicit todos, not hidden issues.


## 2026-05-20e

- Reversed the 'prefer separate Bash tool calls' rule from 2026-05-20d. User correctly identified that the token cost of separate calls is PERMANENT and ACCUMULATES across every subsequent turn's context window (Anthropic's prompt cache softens it but doesn't eliminate it), while the prompt cost of a chained compound is one-time and self-eliminating via 'Allow Always.' On a long session with several chained operations per turn, the cumulative context burn is non-trivial (5-15% extra) — directly competes with the context window budget. Worse, the narrative interstitials between separate calls ('now let me check...') compound further.

- New rule: chain when natural; split only when there's a specific operational reason (need to see one result before deciding the next, isolate possible failure, user explicitly asked). Trust the user to manage their own permission allowlist via Allow Always. Most repeated compounds get whitelisted in a click and stop prompting; the steady state is chain-freely-no-prompts, not separate-forever.

- This is a self-correction in response to a real critique. Token economics in long sessions matter more than I initially weighted them.


## 2026-05-20d

- Added a hard rule to .github/AGENTS.md: 'Prefer separate Bash tool calls over chained commands.' Claude Code's permission matcher checks the full literal Bash command string against the user's allow list — `cd foo && pnpm lint` matches no rule, even though `cd:*` and `pnpm lint:*` are both individually allowed. The compound prompts; separate calls don't.

- The rule directs the orchestrator to run read-only diagnostic work (status checks, log inspections, listing directories, version queries) as separate Bash calls instead of chaining with `&&`, `;`, or `|`. Token overhead is real but small (~300-500 extra tokens per former chain) compared to the user-facing friction of clicking 'Allow Once' on every novel compound.

- Reserved chaining cases: operations that must be atomic (mkdir foo && cd foo), shell-pipeline operations where the pipe is essential (grep X file | head -3), and build/test pipelines where the chain is the natural form (pnpm build && pnpm test). For other cases, the orchestrator runs each command independently.

- No effect on what gets done — just on how the commands are invoked. Eliminates a common source of permission-prompt friction without changing capabilities.


## 2026-05-20c

- Updated /mode solo to check for outstanding worktree work before flipping. Previously the command just confirmed the philosophical tradeoff and wrote .github/.agent0-mode. That left a gap: if the user had uncommitted code or unmerged commits in active worktrees from prior review-mode work, switching to solo orphaned those changes — future writes went to main, but the worktree contents didn't move.

- Now Phase 2a runs `git worktree list` and checks each non-main worktree for uncommitted files (`git status --short`) and unpushed commits (`git log @{upstream}..HEAD`). If anything outstanding is found, the user gets a clear preview of what would be orphaned and three choices: cancel (recommended — clean up first), proceed (accept the orphaning), or fold the mode-switch into a workflow that handles each worktree manually.

- If no active worktrees exist (or only the main one is listed), the check is silent — no warning fires when there's nothing to lose.

- Clarified in docs/getting-started.md FAQ: knowledge artifacts never move on a mode switch (they were always in main), only code changes are at risk if there's outstanding worktree work. /help inherits.

- No behavior change to /mode review — switching back to review just deletes the marker file; review is the default so no file is needed to express it.


## 2026-05-20b

- Added scripts/statusline.sh — a small bash script that prints the project's current framework version (and mode if solo) to stdout. Designed to be invoked by Claude Code's `statusLine.command` setting so the framework version is visible at the bottom of every chat session, without typing /version. Walks up to the main tree via `git rev-parse --git-common-dir` so it works from any worktree.

- Output formats: `Agent0 v2026-05-20b (solo)` if in solo mode, `Agent0 v2026-05-20b` in default review mode, or empty (no status line content) for projects that haven't adopted the framework or aren't git repos at all. The empty case is intentional — installing globally is safe; non-adopted projects just show no status.

- Distributed via the manifest as additive — adopted projects get a local copy at scripts/statusline.sh. Install instructions in the script's header and in a new docs/getting-started.md FAQ entry. Typical install: `cp scripts/statusline.sh ~/.agent0/statusline.sh` then add `statusLine.command: ~/.agent0/statusline.sh` to Claude Code's settings.json. One-time setup per machine; works across all framework-adopted projects.

- Addresses the 'I have multiple chats going and don't want to type /version in each one' friction. Status line is passive, continuous, and visible — flip to a chat, see the version immediately.


## 2026-05-20a

- Strengthened the 'Link MD files in chat output' hard rule in .github/AGENTS.md to fix two real problems surfaced in testing.

- (a) Continuous linking. While the orchestrator is actively working on a particular .md artifact (writing a spec, iterating on a verification.md, drafting a theme, investigating a bug report), it now includes a 'Working on:' link to that artifact in EVERY response about the work — not just at the end of the command. The link becomes a persistent context indicator the user can click at any point.

- (b) Absolute paths for previewability. The earlier rule said 'use Markdown link syntax,' but project-relative paths fail to preview when the orchestrator's session is in a worktree and the file lives in the main tree (the error message: 'File could not be read. It may have been deleted or moved, or it lives outside the session folder'). Knowledge artifacts always live in the main tree, so a worktree-relative link can't reach them. The orchestrator now resolves the main tree's absolute path via `git rev-parse --git-common-dir | xargs dirname` and uses THAT in link targets. The display label can stay readable as a relative-style path — only the URL target needs to be absolute.

- Use the absolute path by default unless the orchestrator has explicitly verified it's already in the main tree. Solo mode (recommended for solo projects) sidesteps the problem entirely — the session and files share one tree, so all paths preview cleanly.

- Added a new FAQ entry to docs/getting-started.md explaining the 'File could not be read' error and how to fix it (switch to solo mode, or expect absolute paths in links). /help inherits.


## 2026-05-20

- Added /feature-tree — regenerates FEATURE_TREE.md at the repo root, a glanceable table of contents of every feature in the project. Each feature gets: type (spec/contract vs cover/snapshot), 1-2 sentence summary extracted from requirements.md or verification.md, verification status (passing/failing/pending/not-yet-run with last-run timestamp), and clickable Markdown links to all of the feature's files. Aggregate stats at the top: total features, count by type, count by status.

- Auto-regeneration: /spec, /cover, and /verify now end with a 'regenerate FEATURE_TREE.md' step. The file stays current without the user having to remember anything. /feature-tree can also be invoked manually for force-refresh, dry-run (--check), or to print full content (--verbose).

- Dropped scripts/generate-changelog.py. CHANGELOG.md is now regenerated by the orchestrator on demand (token-driven, not script-driven) — closer to the framework's 'Markdown + conventions, nothing else' stance. The maintainer workflow becomes: edit MANIFEST.json, ask Claude to regenerate CHANGELOG.md. docs/extending-the-framework.md updated to reflect this. (bootstrap.sh still uses Python because JSON parsing in pure bash is genuinely painful; that's a different beast.)

- FEATURE_TREE.md added to AGENTS.md knowledge-artifacts list (always written to main tree) and the framework .gitignore. Knowledge artifacts now: specs, verifications, bug reports, themes, responsive-strategy, PROGRESS_REPORT, NEXT_STEPS, FEATURE_TREE, framework-version.

- /adopt-framework now asks solo-vs-review at install time as question 1 of Phase 3 (previously question 1 was 'tier'). For solo developers, picking 'solo' eliminates the worktree round-trip entirely — knowledge artifacts AND code changes go directly to the main tree, no need to ever tell Claude 'write to the real files.' If the user picks solo, .github/.agent0-mode is set to 'solo' during slot-filling. Addresses a common adoption-time confusion: solo developers don't realize they're operating in 'review' mode and end up manually working around the worktree behavior.

- docs/getting-started.md gains a new FAQ entry 'Where do my files actually land — main tree or worktree?' that walks through what mode means and how main-tree resolution works. /help inherits.


## 2026-05-19c

- Added a hard rule to .github/AGENTS.md: 'Link MD files in chat output.' Whenever an Agent0-generated .md file is mentioned in chat (orchestrator summaries, dispatch suggestions, next-step hints), format the path as a clickable Markdown link — `[path](path)` — so the user can preview without manually copying. Applies to every framework artifact: spec files, bug reports, PROGRESS_REPORT.md, NEXT_STEPS.md, theme files, responsive-strategy.md, framework docs.

- Bare paths inside fenced code blocks don't render as links — they show as literal text. Updated the most-visible command summary outputs (/spec, /verify, /cover --discover, /report, /nextsteps, /report-bug) to keep the structural summary in a code block but break the file references out as Markdown links below. Dispatch suggestions (`@software-engineer investigate <link>`) also use linked paths so the user can preview the target file before running the dispatch.

- The rule lives in AGENTS.md as the single source of truth — every orchestrator reads it before any output. Individual prompts that haven't been updated yet will inherit the rule via the orchestrator. If a prompt's output is found showing bare paths in code blocks, that's the bug to fix.

- No effect on file contents — only on how chat output formats path references. The verification.md, spec files, bug reports themselves remain unchanged.


## 2026-05-19b

- Added /nextsteps — focused 'what to work on next' command. Asks each agent the single question: what should we work on next? No ratings, no gaps analysis, no concerns inventory. Writes NEXT_STEPS.md at the repo root with a cross-agent prioritized table (priority / action / why / raised-by / effort / tied-to). Each recommendation is tied to a concrete artifact when possible (verification CP id, bug id, spec name). Supports --horizon short|medium|long to focus on different time scales.

- Added --only and --exclude flags to /report. Filter the agent roster for the roundtable. /report --only architect produces a single-agent report; /report --exclude test-engineer convenes everyone else. Mutually exclusive flags. Single-agent reports work — scorecard becomes one row; top priorities come straight from that agent. Same filter convention applies to /nextsteps.

- Both flags support comma-separated lists for multiple agents: --only architect,security-reviewer or --exclude test-engineer,verification-engineer.

- NEXT_STEPS.md added to the AGENTS.md knowledge artifacts list — always written to the main tree regardless of worktree. Added to the framework's .gitignore alongside PROGRESS_REPORT.md.

- Updated CLAUDE.md slash-commands table, docs/getting-started.md (new /nextsteps section + /report flag examples), and the changelog. /help inherits both.


## 2026-05-19a

- Added /mode — per-project setting for whether code changes use worktree isolation. `review` (default) keeps the worktree review checkpoint; `solo` skips it and writes code directly to the main tree alongside knowledge artifacts. Designed for solo projects where the worktree round-trip is friction without benefit; the user trades the review checkpoint for less overhead and relies on git/GitHub for rollback.

- Mode is stored at `.github/.agent0-mode` (single-line file). Absent means `review`. The orchestrator reads this at session start and adjusts its worktree-isolation behavior accordingly.

- Switching to solo prompts the user to confirm the tradeoff first — no silent behavior changes. Suggested but not required: add `.github/.agent0-mode` to `.gitignore` if you don't want collaborators inheriting your mode setting.

- Knowledge artifacts ALWAYS go to the main tree regardless of mode — the rule from 2026-05-19 stands. Mode only affects code-change routing.

- Updated AGENTS.md with a new hard rule about mode-driven isolation and an extended 'Knowledge artifacts and worktrees' section explaining the solo-vs-review behavior. Added FAQ entry to docs/getting-started.md so /help surfaces solo mode when users ask about reducing overhead.


## 2026-05-19

- Established a hard rule for git-worktree workflows: knowledge artifacts (specs, verification.md, bug reports, progress reports, themes, ui review notes, the framework-version file) always land in the MAIN TREE, not in any worktree. Code changes (implementation, tests, debug panel code) still go through worktrees as normal. This guarantees a clean handoff to any new conversation — whether it starts in the main tree or a fresh worktree, the project's knowledge is immediately visible.

- Added a 'Knowledge artifacts and worktrees' section to .github/AGENTS.md that enumerates which files count as knowledge artifacts, gives the implementation rule (`git rev-parse --path-format=absolute --git-common-dir | xargs dirname` resolves the main tree from anywhere inside the repo, including worktrees), and explains why dual-write was considered and rejected (drift + git-status confusion).

- Added a new FAQ entry to docs/getting-started.md so /help surfaces this when users ask about worktrees.

- No prompts were modified — the rule lives in AGENTS.md where every orchestrator reads it before acting. Individual prompts trust the orchestrator to follow it. If a prompt is found writing knowledge artifacts to a worktree path in practice, that's a bug; fix the prompt to use the main-tree resolution command.


## 2026-05-18c

- Web-debug panel is now a global overlay COMPONENT, not a separate page route. The previous design (panel at GET /__debug) defeated its own purpose — navigating to a debug page meant leaving the page you wanted to debug, losing state and re-render context. The new model mounts <DebugPanel/> globally in the host app's root layout. It toggles open/closed via the hotkey (Ctrl+Shift+D / Cmd+Shift+D) and renders as a fixed-position sidebar over (or alongside) the running page.

- Default dock position: left, full height, ~360px wide. Page content's left margin is increased when the panel opens, so the page is fully visible next to the panel and re-renders responsively as the user interacts with checkpoints, flags, and probes. Alternative dock positions: right, bottom, float (detached, doesn't push content — useful for testing pure viewport width).

- Panel content is route-aware via the host stack's pathname hook (`usePathname()` in Next.js, `useLocation()` in React Router, etc.). When the user navigates the underlying app, the panel re-renders with content for the new route — same panel, different specs.

- API namespace moved from /__debug/api/* to /api/__debug/* — the panel is no longer at a route, so the API endpoints stand alone under the project's standard /api/ prefix with the __debug subnamespace for clear gating and easy demolition.

- Added debug/state.{ts,js} as a new required client module — manages panel open/dock/tab state, persisted to localStorage so the panel remembers its position across reloads. Hotkey now toggles this state instead of navigating.

- Updated SKILL.md, debug-panel-engineer role, /install-debug-panel plan structure, and /demolish-debug inventory to reflect the new model. Demolish also looks for legacy v1 panel-as-page artifacts (app/__debug/, etc.) so projects that installed under v1 can clean up cleanly.

- Stack-specific notes updated: Next.js mounts in app/layout.tsx after {children}; Vite/React in App.tsx at the top level; Rails/Django/Phoenix inject the panel via a layout-template conditional. Same model everywhere — global mount, not a route.


## 2026-05-18b

- Surfaced and fixed a systemic flaw in several slash-command prompts: they instructed subagents to 'ask the user' inline, but subagents in Claude Code run in their own isolated context and cannot prompt interactively. Real-world test runs caught the contradiction and applied sensible workarounds; this update bakes the right pattern in.

- Added a HARD RULE to .github/AGENTS.md: subagents never prompt the user directly. All interactive flow lives in the orchestrator (the main session running the slash command). Subagents accept structured input, do their work, and return structured output. When a workflow needs user input mid-task, the subagent returns a needs-input signal; the orchestrator asks the user; the orchestrator re-dispatches the subagent with the answers included.

- Rewrote /verify Phase 3b (run mode) as a two-step split: subagent runs the automated portion only, marking manual/mixed CPs as `pending: needs walk-through` and prereq-blocked CPs as `pending: needs <prereq>` (e.g. `pending: needs postgres`); orchestrator then walks the user through the walk-through pendings interactively in the main session.

- Enriched the verification.md `Last result` schema: added `pending: needs walk-through`, `pending: needs <prereq>`, and `pending: review` as first-class result states alongside pass/fail/skip. Distinguishes 'feature is broken' (fail) from 'environment is missing' (pending: needs prereq) — the latter is no longer recorded as a failure.

- Added `pending` as a frontmatter `status` value for verifications that have pendings but no fails — distinguishes 'don't know yet' from 'have problems.'

- Rewrote /install-debug-panel Phase 3 as propose → orchestrator confirms → execute. Subagent proposes file layout + env-var + probe stubs; orchestrator shows plan to user with y/n/edit; subagent re-dispatched with confirmed plan to actually write files. No more subagent-side confirmation prompts.

- Rewrote /theme actions apply/save/mix to move user Q&A into the orchestrator. For apply: subagent proposes plan, orchestrator confirms, subagent executes. For save: orchestrator collects mood/best-for/not-for metadata first, then dispatches subagent. For mix: orchestrator collects all blend choices (color base, headings, body, spacing, motion) up front, dispatches subagent to synthesize, then loops on optional refinements.

- Rewrote /ui-review Phase 4 (responsive-strategy establishment) with the same pattern. Subagent recommends an approach; orchestrator confirms with user; @architect gate-checks; orchestrator writes the strategy file.

- Updated verification-engineer, debug-panel-engineer, and ui-ux-engineer role files with explicit 'you never prompt the user directly' rules referencing the AGENTS.md hard rule.

- Run summary in /verify now categorizes pendings separately from skips, includes 'to unblock: ...' hints for prereq-blocked CPs, and surfaces walk-through pendings with the action that resolved them.


## 2026-05-18a

- Updated /cover --discover final summary (Phase D6) to inline each feature's verification.md path with the feature name, using an indented arrow notation (`→ .github/specs/{feature}/verification.md`) on the line below each entry. Previously the path list lived in a separate 'Files written' section at the bottom, requiring users to cross-reference feature names to paths. Now they're co-located so the user can scan the list and jump straight to any file.


## 2026-05-18

- Added @ui-ux-engineer agent (canonical + shim). Reviews user experience across three axes: flow friction (minimum-friction default), adaptive design per viewport tier (collaborates with @architect on strategy), and theme consistency. Engagement-hacking analysis is opt-in via --engagement flag and always lives in a SEPARATE output section so users can take or leave it per site type. Dark patterns (forced continuity, manipulative urgency, confirmshaming, hidden costs) are explicitly out of scope even with --engagement. Operates via the shopper showroom model for theme work — shows options, asks 'this or this,' narrows from responses; never makes users describe styling in design vocabulary.

- Added /theme command — browse, apply, save, import (--from-repo), or mix design themes. Themes live at .github/themes/{name}/THEME.md as design tokens (JSON: colors, typography, spacing, radii, shadows, motion) + philosophy + component examples. Visual depth flags: --text (default), --swatch (inline color/typography blocks), --mockup1 (single component), --mockup2 (small page), --mockupfull (Playwright screenshot — degrades gracefully if Playwright not installed).

- Added /ui-review command — three-axis feature audit. Default minimum-friction. Opt-in --engagement adds findings in a separate section. Optional --viewport tier focus, --axis drill-down (flow|adaptive|theme). First invocation on a project also establishes .github/specs/_design/responsive-strategy.md jointly with @architect.

- Added .github/skills/responsive-design/SKILL.md — the canonical contract for adaptive design. Defines four approaches (adaptive components, conditional rendering, multiple builds, progressive enhancement) with explicit tradeoffs and a decision matrix. Establishes viewport-tier vocabulary: mobile (< 640), tablet (640–1023), desktop (1024–1919), wide (≥ 1920). The user's high-resolution experience never has to compromise for mobile by default — projects pick the approach that fits their needs.

- Added .github/themes/ directory with README, template, and three starter themes (clean-modern, warm-editorial, bold-tech) demonstrating the contract. Starter themes are examples of the format, not opinions about what projects should look like. Per-project themes are user-owned; cross-project sharing happens via the user's own private themes repo (referenced by /theme import --from-repo {url}), never via the framework manifest. The framework itself stays brand-neutral.

- Updated AGENTS.md roster with @ui-ux-engineer; updated greenfield lifecycle with step 7 (UI/UX review). Updated CLAUDE.md tables. Updated docs/getting-started.md with the new agent, two new commands, themes and responsive-design concepts, and FAQ entries on shopper-showroom theme selection and minimum-friction vs engagement-hacking distinction.

- /help inherits all changes automatically — it reads from docs/getting-started.md, so /help agents, /help commands, /help concepts, /help faq all surface the new content without a separate prompt edit.


## 2026-05-15h

- Added /cover --discover mode. Scans the codebase, groups surfaces into proposed features (using path-prefix, directory, naming-similarity, and adjacent-surface heuristics), and presents a structured proposal to the user. The user accepts (y), edits (e — walks each feature with rename/split/merge/drop/claim-unclaimed options), or cancels (n) before ANY file is written. After confirmation, batch-runs /cover for each feature in sequence with a one-line progress marker. Final summary lists checkpoints + concerns per feature and reminds the user that all output is code-derived (snapshots, not contracts).

- Added 'What counts as a feature?' section to the /cover prompt — defines the feature-vs-surface distinction (one feature = one verification.md = many surfaces; two features can share a surface) and gives heuristics for picking boundaries.

- Updated /cover shim with the new invocation patterns and a feature-vs-endpoint clarification.

- Updated docs/getting-started.md /cover section with the same feature-vs-surface model and --discover usage. Added FAQ entry 'How do I pick feature boundaries for /cover?' so /help drills into this when users ask.

- /help inherits the changes automatically — it reads from getting-started.md, so the new FAQ entry and /cover guidance surface via /help faq and /help commands without a separate prompt edit.


## 2026-05-15g

- Added /help — the newbie on-ramp. Friendly overview command that emits a goal-oriented digest (no args) or drills into a specific topic (agents, commands, concepts, workflow, debugging, updating, faq). Reads from docs/getting-started.md locally; falls back to GitHub if the local file is missing. Adapts to what's actually installed in the project (e.g. lists domain-expert agents alongside the standard roster).

- Added docs/getting-started.md — the long-form newbie-friendly guide. Covers what the framework is, the five-minute tour, every agent and when to call them, every slash command organized by user goal, the big concepts (dual-tool layout, specs, verification, bugs, debug surface, update flow), and a FAQ. Plain language, no jargon without explaining. This is the comprehensive document /help draws from.

- docs/getting-started.md is in the manifest as additive — adopted projects get a local copy via /update-framework, so /help works offline and developers don't have to go to GitHub to read it. The other docs/ files (workflow guides for framework maintainers) remain repo-internal.


## 2026-05-15f

- Added /version — read-only sibling of /update-framework. Reports installed version (.github/.framework-version), latest available upstream (MANIFEST.json), the gap between them, the full list of available slash commands, and a 'what's new since your last sync' digest. Network-tolerant — degrades to local-only when offline. Supports --offline (skip remote check) and --changelog (print full history).

- Added CHANGELOG.md at the repo root — generated from MANIFEST.json's `changelog` array by scripts/generate-changelog.py. GitHub-renders nicely when browsing the repo. Adopted projects pull a copy via /update-framework so they can read history locally without going to GitHub. Don't edit by hand — edit MANIFEST.json's changelog array, then re-run the script.

- Added scripts/generate-changelog.py — Python script that regenerates CHANGELOG.md from MANIFEST.json. Framework-maintainer tooling (not in the distributed manifest). Run after every version bump.


## 2026-05-15e

- Stage 3 of the spec-bound debug surface: the web-debug panel. Opt-in module for web projects whose architect approves the stack fit. Mounts at /__debug, gated by an env var (DEBUG_PANEL=1 / NEXT_PUBLIC_DEBUG_PANEL=1 / VITE_DEBUG_PANEL=1 depending on stack). OFF by default — panel route returns 404 when env var is unset; this is the load-bearing safety property and is non-negotiable. Renders verification.md content joined to the current route: per-checkpoint status with re-run buttons for automated ones, feature-flag toggles (localStorage-backed), state probes (user-implemented), and a 'copy bug report to clipboard' button that emits Markdown matching /report-bug's format.

- Added /install-debug-panel — confirms intent + safety posture with user, routes to @architect for stack-fit review (APPROVE/REVISE/REJECT), then routes to @debug-panel-engineer for assessment + implementation in the host project's stack. Generates probe stubs from verification.md ## State to surface declarations. Refuses to generate probes whose names indicate secret-reading.

- Added /demolish-debug — fully removes the panel from the host project. Two confirmation gates (intent + specific deletion plan). Deletes /__debug routes and the debug/ helper directory; surgically removes hotkey mount from root layout and DEBUG_PANEL line from .env.example; REPORTS (does not auto-fix) host-code files that import debug helpers. Verification.md files are deliberately untouched — they're independent of the panel and survive re-install.

- Added @debug-panel-engineer agent (canonical + shim). Stack-specific implementer. Reads .github/skills/web-debug/SKILL.md as its contract. Declines cleanly when the stack isn't a fit (no HTTP routing, no frontend framework, no env-var gating, /__debug already taken). Never adds new dependencies. Never injects code into host components — only reads files, localStorage, and user-implemented probes.

- Added .github/skills/web-debug/SKILL.md — the canonical contract for what the panel must do regardless of stack. Defines required surfaces (/__debug page, /__debug/api/manifest, run-checkpoint, probe endpoints), required client modules (panel, flags, probes, hotkey, gate), how the panel chooses what to render (matches current route against verification.md Surfaces sections), how flags work (localStorage with getDebugFlag helper), how the report-bug button works (clipboard handoff to /report-bug), and the four non-negotiable safety properties: off by default, reversible, no code injection, no secrets in probes.

- Updated AGENTS.md roster and CLAUDE.md tables to include debug-panel-engineer and the two new commands.

- Known limitation in v1: panel reads .github/specs/*/verification.md via runtime filesystem reads. If the host project is built and deployed as a static artifact that doesn't include .github/, the panel's manifest endpoint will return empty. Static-export support (build-time JSON generation) is future work.


## 2026-05-15d

- Added /cover — generates a code-derived verification.md for an existing feature that has no spec. The brownfield on-ramp: most real projects adopt Agent0 after they have code, and /spec → /verify only covers greenfield work. /cover takes a feature name and user-supplied surfaces (routes, endpoints, files, commands), reads the code at those surfaces via @verification-engineer, and writes .github/specs/{feature}/verification.md with `source: code` in frontmatter. Each checkpoint uses 'Currently:' prefix language to distinguish snapshot from contract. Suspected bugs go in a separate ## Concerns section, not as checkpoints, so the agent never silently 'fixes' current behavior to describe ideal behavior.

- Updated verification.md schema: new mandatory `source: spec | code` frontmatter field. Spec-derived files document desired behavior (contract). Code-derived files document current observable behavior (snapshot). A code-derived verification can be upgraded later by writing requirements.md retroactively and running /verify {feature} --bootstrap — the source flips to spec.

- Updated verification-engineer role with the two-mode distinction: spec-derived (read .github/specs/) and code-derived (read user-supplied surfaces). Code-derived mode has extra rules: cite source files for every checkpoint, never infer surfaces beyond what the user gave, never silently fix buggy current behavior, flag concerns separately from checkpoints.

- Updated AGENTS.md lifecycle with two paths — greenfield (spec → architect → implementation → tests → reviews → verify) and brownfield (cover → triage concerns → verify → optionally upgrade to spec-derived). Both paths converge on verification.md; Stage 3 (web debug panel) renders both identically.

- Stage 2.5 of the spec-bound debug surface. Stage 3 (web debug panel) is next.


## 2026-05-15c

- Added /verify — bootstraps or runs a verification.md for a spec. Bootstrap mode reads requirements.md/design.md/tasks.md and writes .github/specs/{feature}/verification.md with structured checkpoints (Type: automated|manual|mixed, Steps, Pass/Fail criteria, Automation command, Last result). Run mode executes the automated checkpoints via Bash, walks the user through manual ones, and records pass/fail with timestamps inline. Failing checkpoints suggest a /report-bug dispatch — closes the loop with Stage 1. Supports --bootstrap (force regenerate) and --dry-run (lint the verification.md without executing).

- Added verification-engineer agent (canonical + shim). Translates spec acceptance criteria into checkpoints; picks stack-appropriate automation tooling from what the project already uses; never installs new dependencies or writes production code. Listed in AGENTS.md roster and CLAUDE.md agents table.

- Updated lifecycle in AGENTS.md to add step 6: Verification via /verify {feature}.

- This is Stage 2 of the spec-bound debug surface. Stage 3 (web debug panel) will surface verification.md content joined to current route.


## 2026-05-15b

- Added /report-bug — captures a structured bug report at .github/bugs/{timestamp}-{slug}.md. Bundles the user's description (intent / expected / actual / where) with auto-captured project state (git diff, recent commits, active spec, environment, framework version) and suggests a routing agent based on what the bug touches. Writes the file and stops — does NOT auto-invoke the agent; user controls dispatch. This is Stage 1 of the spec-bound debug surface: the structured hand-back channel that replaces 'paste console, screenshot, describe what I clicked.' Stage 2 (verification artifacts) and Stage 3 (web debug panel) will build on top.

- Added .github/bugs/ directory with README documenting the bug-report lifecycle (open → in-progress → resolved / wont-fix / cant-reproduce).


## 2026-05-15a

- Overhauled /report prompt. Agents now break their rating into five sub-dimensions (1–10 each) with a one-line justification per dimension; composite is the mean. 'Build next' is now a priority/action/why/effort table with P0/P1/P2 levels and S/M/L effort tags. Output file gains a composite scorecard, top-priorities table, and trends-since-last-report table. Phase 5 console summary is now substantial (scorecard, top 3 priorities, notable observations) rather than a one-liner — addresses the 'no response shown' problem.

- Agents who return thin output get one retry; if they still won't expand, they're flagged in the scorecard.


## 2026-05-15

- Added /agents — roster lookup, one specialty line per agent.

- Added /report — roundtable progress review, writes timestamped PROGRESS_REPORT.md.

- Added /update-framework — pull additive updates from GitHub via curl.

- First versioned manifest. Prior to this, the framework was distributed by copy-paste.
