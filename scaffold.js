/*
 * Scaffold — in-app spec overlay for Agent0-Context-Framework projects.
 *
 * Devtools for your specs: a collapsible pill → drawer that shows the CURRENT
 * page's node from FEATURE_TREE.json, its Invariants (non-negotiables) and
 * Flair (Claude's changeable choices), and a syntax-highlighted editor for both
 * as one Markdown document — read it, edit it, copy it straight into Claude Code.
 *
 * Self-contained, zero-dependency, Shadow-DOM isolated. Served by the host at
 * /__scaffold/scaffold.js (dev-only, env-gated) per .github/skills/scaffolding/SKILL.md.
 * Makes NO network calls except same-origin /__scaffold/* — never calls any AI.
 * Install with /install-scaffold, tear down with /demolish-scaffold.
 */
(() => {
  "use strict";
  if (window.__AGENT0_SCAFFOLD__) return;
  window.__AGENT0_SCAFFOLD__ = 1;

  const BASE = "/__scaffold";
  const LS_OPEN = "a0scaffold.open", LS_TAB = "a0scaffold.tab", LS_FS = "a0scaffold.fs";
  // Storage can be missing or throw (privacy modes, sandboxed frames, blocked site data).
  // Fall back to memory so the panel still works — it just won't remember between visits.
  const LS = (() => {
    try { const s = window.localStorage; s.setItem("__a0", "1"); s.removeItem("__a0"); return s; }
    catch (e) { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; }
  })();
  const LS_VIEW = "a0scaffold.view", LS_BOPEN = "a0scaffold.board.open", LS_BOPTS = "a0scaffold.board.opts";
  const readLS = (k, fb) => {
    try { const v = JSON.parse(LS.getItem(k)); return v && typeof v === "object" ? v : fb; }
    catch (e) { return fb; }
  };

  /* STANDALONE mode: the same panel served as its own page (canvas-server's /specs)
     instead of injected over a host app. There's no route to match, so the node is
     always picked by hand — which is what makes this work for desktop, CLI and
     API-only projects that have no HTML surface to inject into. */
  const STANDALONE = !!window.__AGENT0_SCAFFOLD_STANDALONE;

  const S = {
    data: null, err: null,
    open: STANDALONE || LS.getItem(LS_OPEN) === "1",
    tab: STANDALONE ? (LS.getItem(LS_TAB) === "req" ? "req" : "all")
                    : (LS.getItem(LS_TAB) || "page"),
    nodeId: null,           // manual node selection (null = follow the route)
    editing: false, doc: "", dirty: false,
    fs: +LS.getItem(LS_FS) || 12.5,
    q: "", qFocus: false,
    toast: null, toastBad: false, toastTimer: 0,
    saving: false,
    // the board: All specs as features -> sections -> items, plus each thread's job
    view: LS.getItem(LS_VIEW) === "list" ? "list" : "board",
    tasks: undefined, jobs: undefined, boardBusy: false,
    bOpen: readLS(LS_BOPEN, {}),
    bOpts: Object.assign({ activeOnly: false, showDone: false, wip: 3 }, readLS(LS_BOPTS, {})),
    drag: null, focusCard: null,
  };

  /* ---------------- data helpers ---------------- */
  const tree = () => (S.data && S.data.tree) || {};
  const nodes = () => tree().nodes || [];
  const roomsList = () => (tree().rooms || []).slice().sort((a, b) => (a.order || 999) - (b.order || 999));
  const requests = () => (S.data && S.data.requests) || [];
  const editable = () => !!(S.data && S.data.editable);
  let _by = null, _byOf = null;
  function byId() {
    if (_byOf !== nodes()) { _by = {}; nodes().forEach(n => _by[n.id] = n); _byOf = nodes(); }
    return _by;
  }
  const specd = n => !!(n && n.artifacts && n.artifacts.spec);
  const flairOf = n => (n.flair && n.flair.length) ? n.flair
    : [n.summary, n.detail].filter(s => s && s.trim());   // seed view until a real ## Flair exists
  const KIND_ICON = { page: "▢", component: "▣", endpoint: "⇄", service: "⚙", schema: "▤", integration: "↗", feature: "★" };
  const ST_COLOR = { planned: "var(--dim)", "in-progress": "var(--amber)", built: "var(--blue)", verified: "var(--green)" };
  const ACT_COLOR = { cover: "var(--blue)", verify: "var(--green)", spec: "var(--violet)", note: "var(--amber)", "spec-edited": "var(--teal)" };

  const esc = s => String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const slug = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  function timeAgo(ts) {
    const d = Date.now() - new Date(ts).getTime();
    if (!(d >= 0)) return "";
    const m = Math.floor(d / 60000);
    if (m < 1) return "just now";
    if (m < 60) return m + "m ago";
    const h = Math.floor(m / 60);
    if (h < 48) return h + "h ago";
    return Math.floor(h / 24) + "d ago";
  }

  /* IDE-ish inline highlighting: code ticks / keywords / paths / strings / numbers.
     Split on `code` spans first so later passes never touch their contents. */
  function hl(raw) {
    return String(raw == null ? "" : raw).split(/(`[^`]+`)/).map(p => {
      if (p.length > 2 && p.startsWith("`") && p.endsWith("`"))
        return '<span class="c-code">' + esc(p.slice(1, -1)) + "</span>";
      let t = esc(p);
      t = t.replace(/\b(MUST NOT|MUST NEVER|DO NOT|MUST|NEVER|ALWAYS|ONLY|REQUIRED|CANNOT|SHALL)\b/g, '<span class="c-kw">$1</span>');
      t = t.replace(/(^|[\s(])([\w.-]+\/[\w./-]+|[\w-]+\.(?:jsx?|tsx?|cjs|mjs|css|md|json|sql|py|html))\b/g, '$1<span class="c-str">$2</span>');
      t = t.replace(/'([^'\s]{1,40})'/g, "<span class=\"c-str\">'$1'</span>");
      t = t.replace(/\b(\d+(?:\.\d+)?)(ms|s|px|%|x)?\b/g, '<span class="c-num">$1$2</span>');
      return t;
    }).join("");
  }

  /* ---------------- the spec document: node <-> markdown ----------------
     One document holds both halves, the way a spec reads on paper. The two
     headings are the only structure that matters; everything else is prose. */
  const H_INV = "## MUST NEVER CHANGE";
  const H_FLR = "## CAN CHANGE";
  const CAP_INV = "*Rules this page must never break. Claude treats these as law.*";
  const CAP_FLR = "*Choices Claude made that you never asked for. Edit freely.*";

  function docFromNode(n) {
    const inv = n.invariants || [], flr = flairOf(n);
    const L = ["# " + (n.title || n.id), ""];
    L.push(H_INV, "", CAP_INV, "");
    if (inv.length) inv.forEach(i => L.push("- " + i)); else L.push("- ");
    L.push("", H_FLR, "", CAP_FLR, "");
    if (flr.length) flr.forEach(i => L.push("- " + i)); else L.push("- ");
    return L.join("\n") + "\n";
  }

  function parseDoc(md) {
    const out = { invariants: [], flair: [] };
    let sec = null;
    String(md).split("\n").forEach(line => {
      const h = line.match(/^##\s+(.*)$/);
      if (h) {
        const u = h[1].toUpperCase();
        sec = (u.indexOf("NEVER") >= 0 || u.indexOf("INVARIANT") >= 0) ? "invariants"
            : (u.indexOf("CAN CHANGE") >= 0 || u.indexOf("FLAIR") >= 0) ? "flair" : null;
        return;
      }
      if (/^#\s/.test(line) || !sec) return;
      const t = line.trim();
      if (!t) return;
      if (t.length > 1 && t.startsWith("*") && t.endsWith("*")) return;   // caption line
      const v = t.replace(/^[-*]\s*/, "").trim();
      if (v) out[sec].push(v);
    });
    return out;
  }

  /* line-level highlighting for the editor overlay */
  function hiDoc(src) {
    let sec = null;
    return String(src).split("\n").map(line => {
      if (/^#\s/.test(line)) return '<span class="h-title">' + esc(line) + "</span>";
      const h = line.match(/^##\s+(.*)$/);
      if (h) {
        const u = h[1].toUpperCase();
        sec = (u.indexOf("NEVER") >= 0 || u.indexOf("INVARIANT") >= 0) ? "inv"
            : (u.indexOf("CAN CHANGE") >= 0 || u.indexOf("FLAIR") >= 0) ? "flr" : null;
        return '<span class="h-sec-' + (sec || "x") + '">' + esc(line) + "</span>";
      }
      const t = line.trim();
      if (t.length > 1 && t.startsWith("*") && t.endsWith("*"))
        return '<span class="h-cap">' + esc(line) + "</span>";
      const b = line.match(/^(\s*[-*]\s+)(.*)$/);
      if (b) return '<span class="h-bul">' + esc(b[1]) + "</span>"
        + '<span class="h-' + (sec || "x") + '">' + hl(b[2]) + "</span>";
      return hl(line);
    }).join("\n");
  }

  /* ---------------- route → node matching ---------------- */
  function matchNode(path) {
    const map = (S.data && S.data.routes) || {};
    if (map[path] && byId()[map[path]]) return byId()[map[path]];
    const segs = path.toLowerCase().split("/").filter(Boolean).map(slug).filter(Boolean);
    const pslug = segs.join("-");
    let best = null, bs = 0;
    for (const n of nodes()) {
      if (n.kind !== "page" && n.kind !== "component" && n.kind !== "feature") continue;
      const id = n.id.toLowerCase(), t = slug(n.title);
      let s = 0;
      if (pslug && (id === pslug || t === pslug)) s = 90;
      for (const g of segs) {
        if (s >= 90) break;
        if (id === g || t === g) s = Math.max(s, 70);
        else if (g.length > 3 && id.includes(g)) s = Math.max(s, 45);
        else if (id.length > 3 && g.includes(id)) s = Math.max(s, 40);
      }
      if (s < 60 && path !== "/") {
        for (const sf of (n.surfaces || [])) {
          if (typeof sf === "string" && sf.toLowerCase().includes(path.toLowerCase())) { s = Math.max(s, 60); break; }
        }
      }
      if (s < 35) {
        const src = ((n.artifacts && n.artifacts.files && (n.artifacts.files.source || n.artifacts.files.ui)) || "").toLowerCase();
        const base = slug(src.split("/").pop().replace(/\.\w+$/, ""));
        for (const g of segs) if (g.length > 3 && base && (base === g || base.startsWith(g))) s = Math.max(s, 35);
      }
      if (path === "/" && s < 30 && /(^|-)(home|index|landing|dashboard)($|-)/.test(id)) s = 30;
      if (s > bs) { bs = s; best = n; }
    }
    return bs >= 30 ? best : null;
  }
  const cur = () => STANDALONE
    ? (S.nodeId ? byId()[S.nodeId] : null)          // no host route to match against
    : ((S.nodeId && byId()[S.nodeId]) || matchNode(location.pathname));

  /* ---------------- server ---------------- */
  async function jf(path, opts) {
    const r = await fetch(BASE + path, opts);
    if (!r.ok) { const e = new Error("HTTP " + r.status); e.status = r.status; throw e; }
    return r.json();
  }
  const post = (path, body) => jf(path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });

  async function refresh() {
    try { S.data = await jf("/data"); S.err = null; }
    catch (e) { S.err = String((e && e.message) || e); }
  }

  function toast(msg, bad) {
    S.toast = msg; S.toastBad = !!bad;
    clearTimeout(S.toastTimer);
    S.toastTimer = setTimeout(() => { S.toast = null; render(); }, 4000);
    render();
  }

  async function saveDoc() {
    const n = cur(); if (!n || S.saving) return;
    const parsed = parseDoc(S.doc);
    S.saving = true; render();
    try {
      const res = await post("/save", { node: n.id, invariants: parsed.invariants, flair: parsed.flair });
      S.editing = false; S.dirty = false;
      await refresh();
      // the tree JSON regenerates only at the next /feature-tree — until then,
      // keep showing what was just written to the spec files
      const fresh = byId()[n.id];
      if (fresh && res.mode === "saved") { fresh.invariants = parsed.invariants; fresh.flair = parsed.flair; }
      toast(res.mode === "queued"
        ? "Not spec'd yet — handed to Claude's next session (no AI call made)"
        : "Saved · " + parsed.invariants.length + " invariants, " + parsed.flair.length + " flair");
    } catch (e) { toast("Save failed: " + e.message, true); }
    S.saving = false; render();
  }

  async function queueReq(action, note) {
    const n = cur();
    try {
      const res = await post("/request", { action, node: n ? n.id : null, route: location.pathname, note: note || "" });
      if (res.requests) S.data.requests = res.requests;
      toast("Queued for Claude's next session · no AI call was made");
    } catch (e) { toast("Queue failed: " + e.message, true); }
    render();
  }

  /* ---------------- the board: features, items, jobs ----------------
     Every spec's tasks.md is already a board: "- [ ]" backlog, "- [~]" in progress,
     "- [x]" done. The heading that directly groups a run of checkboxes is the
     sub-feature ("## Phase 1", or "### Part A" under a "## Tasks" container); a
     container heading with no items of its own never shows. Free-form bullets under
     "## Doing" / "## Next" are the spec's own queue and join the board as notes —
     there's no box to flip, so they don't drag.

     A JOB is one thread's plan: .github/jobs/<id>.md, numbered in the order the
     thread will finish its items, written only by that thread. A job item that names
     a spec ("brain-relocation › 1.2 Validate…") is linked to that spec's item, so the
     board can show which thread holds which item.

     As with the spec editor, every bit of Markdown is parsed HERE. The server only
     returns raw files and flips one character, which keeps its writes easy to audit. */
  const COLS = ["next", "doing", "done"];
  const COL_LABEL = { next: "Backlog", doing: "In progress", done: "Done" };
  const BOX = { next: " ", doing: "~", done: "x" };
  const STATUS_COL = { planned: "next", "in-progress": "doing", built: "done", verified: "done" };
  const JOB_COLORS = ["#79c0ff", "#d2a8ff", "#56d4dd", "#7ee787", "#f778ba", "#e3b341"];
  const BOX_RE = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX~])\]\s*(.*)$/;

  const titleOf = id => { const t = String(id).replace(/[-_]+/g, " ").trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
  const inlineCode = t => esc(t).replace(/`([^`]+)`/g, "<code>$1</code>");
  const tally = cards => { const c = { next: 0, doing: 0, done: 0 }; cards.forEach(k => { c[k.state]++; }); return c; };
  // Emphasis is stripped OUTSIDE code spans only: a bold marker that opens on one line and
  // closes on the next must not leave a stray "**", and `f(**kwargs)` must survive intact.
  function cardText(s) {
    return String(s == null ? "" : s)
      .replace(/<!--[\s\S]*?-->/g, "")
      .split(/(`[^`]*`)/)
      .map((p, i) => i % 2 ? p : p.replace(/\*\*/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1"))
      .join("")
      .replace(/\s+/g, " ")
      .trim();
  }

  function parseTasks(md) {
    const lines = String(md == null ? "" : md).split(/\r?\n/);
    const secs = [];
    let cur = null, h2 = "", fence = null, queue = null, last = null;
    const open = (title, path) => { cur = { title, path, cards: [] }; secs.push(cur); last = null; };
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      // A fence closes only on the same character, at least as long, with nothing after it —
      // so a ```` block can show a ``` example without its checkboxes counting as real items.
      if (fence) {
        const c = ln.match(/^\s*(`{3,}|~{3,})\s*$/);
        if (c && c[1][0] === fence[0] && c[1].length >= fence.length) fence = null;
        continue;
      }
      const f = ln.match(/^\s*(`{3,}|~{3,})/);
      if (f) { fence = f[1]; last = null; continue; }
      let m = ln.match(/^(#{1,4})\s+(.*?)\s*#*\s*$/);
      if (m) {
        const t = cardText(m[2]);
        if (m[1] === "#") { h2 = ""; queue = null; last = null; continue; }      // the page title
        if (m[1] === "##") {
          h2 = t;
          queue = /^(doing|next)$/i.test(t) ? t.toLowerCase() : null;
          open(t, t);
        } else open(t, h2 ? h2 + " › " + t : t);
        continue;
      }
      m = ln.match(BOX_RE);
      if (m) {
        const text = cardText(m[3]);
        if (!text) { last = null; continue; }
        if (!cur) open("", "");
        last = { line: i + 1, state: m[2] === " " ? "next" : m[2] === "~" ? "doing" : "done",
                 text, full: text, sub: m[1].search(/\S/) > 0, box: true };
        cur.cards.push(last);
        continue;
      }
      if (queue) {
        m = ln.match(/^[-*+]\s+(.*)$/);
        if (m) {
          const text = cardText(m[1]);
          // "(what you're actively working on)" and its kin are template placeholders
          if (!text || /^\(.*\)$/.test(text)) { last = null; continue; }
          if (!cur) open("", "");
          last = { line: i + 1, state: queue === "doing" ? "doing" : "next", text, full: text, sub: false, box: false };
          cur.cards.push(last);
          continue;
        }
      }
      if (last && /^\s{2,}\S/.test(ln) && !/^\s*(?:[-*+]|\d+[.)])\s/.test(ln)) {
        last.full += " " + cardText(ln);              // a wrapped item keeps all its text for the tooltip
        continue;
      }
      if (!ln.trim()) last = null;
    }
    return secs.filter(s => s.cards.length);
  }

  function todoSections(n) {                           // snapshot mode: FEATURE_TREE.json's flat todo
    const t = n.todo || {}, cards = [];
    COLS.forEach(c => (t[c] || []).forEach(x => {
      const text = cardText(x);
      if (text) cards.push({ state: c, text, full: text, sub: false, box: false });
    }));
    return cards.length ? [{ title: "", path: "", cards }] : [];
  }

  function parseJob(id, md, mtime) {
    const lines = String(md == null ? "" : md).split(/\r?\n/);
    const meta = {};
    let i = 0;
    if (/^---\s*$/.test(lines[0] || "")) {
      for (i = 1; i < lines.length && !/^---\s*$/.test(lines[i]); i++) {
        const m = lines[i].match(/^([A-Za-z_]+)\s*:\s*(.*)$/);
        if (m) meta[m[1].toLowerCase()] = m[2].trim();
      }
      i++;
    }
    const items = [];
    for (; i < lines.length; i++) {
      const m = lines[i].match(/^\s*(\d+)[.)]\s+\[([ xX~])\]\s+(.*)$/);
      if (!m) {
        const h = !meta.title && lines[i].match(/^#\s+(.*)$/);
        if (h) meta.title = h[1].replace(/^Job:\s*/i, "").trim();
        continue;
      }
      const body = m[3].trim(), parts = body.split(/\s+›\s+/);
      const named = parts.length > 1 && /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(parts[0]);
      items.push({ n: +m[1], state: m[2] === " " ? "next" : m[2] === "~" ? "doing" : "done",
                   spec: named ? parts[0] : null, text: cardText(named ? parts[parts.length - 1] : body) });
    }
    return { id, title: meta.title || titleOf(id), thread: meta.thread || "",
             status: (meta.status || "active").toLowerCase(), started: meta.started || "", mtime: mtime || 0, items };
  }

  /* Find the spec item a job item points at: exact text, then a prefix, then a leading item
     number ("1.2", "D15"). Each step links only when exactly ONE item matches — a link that
     could mean two items is left unlinked and flagged, never guessed, because a wrong link
     puts a thread's badge on the wrong card and clears an orphan that is still an orphan. */
  const norm = s => cardText(s).toLowerCase().replace(/[`*_]/g, "").replace(/[\s.:;,!?]+$/, "").replace(/\s+/g, " ").trim();
  function linkJobItem(it, specCards) {
    if (!it.spec) return {};
    const cards = specCards[it.spec];
    if (!cards) return { missing: "spec" };
    const t = norm(it.text);
    const pick = hits => hits.length === 1 ? { card: hits[0] } : hits.length > 1 ? { missing: "ambiguous" } : null;
    const exact = pick(cards.filter(k => norm(k.text) === t));
    if (exact) return exact;
    if (t.length >= 12) {
      const pre = pick(cards.filter(k => { const a = norm(k.text); return a.length >= 12 && (a.startsWith(t) || t.startsWith(a)); }));
      if (pre) return pre;
    }
    const tok = (t.match(/^([a-z]?\d+(?:\.\d+)*[a-z]?)\s/) || [])[1];
    const num = tok && pick(cards.filter(k => norm(k.text).startsWith(tok + " ")));
    if (num) return num;
    // Too short to link on, but say WHY: text that starts several items is ambiguous, not missing.
    if (t && cards.filter(k => norm(k.text).startsWith(t)).length > 1) return { missing: "ambiguous" };
    return { missing: "item" };
  }

  const _parsed = {};
  function parsedFor(id, md) {
    const c = _parsed[id];
    if (c && c.md === md) return c.secs;
    const secs = parseTasks(md);
    _parsed[id] = { md, secs };
    return secs;
  }

  const JOB_RANK = { active: 0, paused: 1, done: 2, dropped: 3 };
  function boardModel() {
    const live = !!(S.tasks && S.tasks.live), by = byId(), ids = [];
    nodes().forEach(n => {
      const has = live && Object.prototype.hasOwnProperty.call(S.tasks.files, n.id);
      if (specd(n) || has || (!live && todoSections(n).length)) ids.push(n.id);
    });
    if (live) Object.keys(S.tasks.files).forEach(id => { if (!by[id]) ids.push(id); });   // newer than the tree

    const rows = ids.map(id => {
      const n = by[id] || { id, title: titleOf(id), room: null, status: "planned", _new: true };
      const secs = live ? (S.tasks.files[id] != null ? parsedFor(id, S.tasks.files[id]) : []) : todoSections(n);
      const all = [];
      secs.forEach((s, si) => { s.count = tally(s.cards); s.cards.forEach(k => { k.si = si; k.spec = id; all.push(k); }); });
      const count = tally(all), fallback = all.length ? null : (STATUS_COL[n.status] || "next");
      return { n, id, secs, all, count, fallback, active: count.doing > 0 || fallback === "doing" };
    });

    const specCards = {};
    rows.forEach(r => { specCards[r.id] = r.all; });
    const jobs = Object.keys(S.jobs || {}).map(id => parseJob(id, S.jobs[id].md, S.jobs[id].mtime));
    // Stable numbers: J1 is the first job started here, and a job keeps its number (and its
    // colour) for life — finishing J1 must not turn J2 into J1. No start time? Use the file's.
    const startKey = j => j.started || (j.mtime ? new Date(j.mtime).toISOString().slice(0, 16).replace("T", " ") : "9999");
    jobs.slice().sort((a, b) => startKey(a).localeCompare(startKey(b)) || a.id.localeCompare(b.id))
      .forEach((j, i) => { j.num = i + 1; });
    jobs.sort((a, b) => ((JOB_RANK[a.status] ?? 4) - (JOB_RANK[b.status] ?? 4)) || (a.num - b.num));
    const claims = new Map();
    jobs.forEach(j => {
      j.live = j.status === "active" || j.status === "paused";
      j.color = j.live ? JOB_COLORS[(j.num - 1) % JOB_COLORS.length] : "#8b949e";
      j.tag = "J" + j.num;
      j.items.forEach(it => {
        const L = linkJobItem(it, specCards);
        it.link = L.card || null;
        it.missing = L.missing || null;
        it.drift = it.link && it.link.state !== it.state ? it.link.state : null;   // tasks.md disagrees
        if (j.live && it.link) { if (!claims.has(it.link)) claims.set(it.link, []); claims.get(it.link).push({ job: j, item: it }); }
      });
      j.done = j.items.filter(x => x.state === "done").length;
      j.doing = j.items.filter(x => x.state === "doing");
      j.now = j.doing[0] || j.items.find(x => x.state === "next") || null;
      j.stale = j.status === "active" && j.mtime > 0 && Date.now() - j.mtime > 24 * 3600e3;
    });

    // Search reaches item text too: a spec shows if its name or any of its items match, and
    // while searching, the sections holding matches open and show only the matching cards.
    const q = S.q.trim().toLowerCase();
    let hits = 0;
    rows.forEach(r => {
      r.hits = 0;
      r.all.forEach(k => { k.hit = !!q && (k.full || k.text).toLowerCase().includes(q); if (k.hit) r.hits++; });
      r.named = !q || r.id.toLowerCase().includes(q) || String(r.n.title || "").toLowerCase().includes(q) || String(r.n.room || "").toLowerCase().includes(q);
      hits += r.hits;
    });
    const shown = rows.filter(r => (!S.bOpts.activeOnly || r.active) && (r.named || r.hits > 0));
    const rank = r => r.count.doing + (r.fallback === "doing" ? 1 : 0);
    const sortRows = rs => rs.slice().sort((a, b) => (rank(b) - rank(a)) ||
      ((b.count.next > 0) - (a.count.next > 0)) || String(a.n.title || a.id).localeCompare(String(b.n.title || b.id)));
    const groups = [], declared = roomsList();
    declared.forEach(rm => {
      const rs = shown.filter(r => r.n.room === rm.id);
      if (rs.length) groups.push({ title: rm.title || rm.id, rows: sortRows(rs) });
    });
    const rest = shown.filter(r => !declared.some(rm => rm.id === r.n.room));
    if (rest.length) groups.push({ title: "Ungrouped", rows: sortRows(rest) });

    const totals = rows.reduce((t, r) => {
      t.items += r.all.length; t.doing += r.count.doing; t.active += r.active ? 1 : 0; return t;
    }, { items: 0, doing: 0, active: 0 });
    // Once any thread runs a job, an in-progress checkbox that NO active job claims is an
    // orphan: stale, or held by a thread that isn't using jobs. (With no jobs at all every
    // item would qualify, which says nothing — so the signal waits for the first job.)
    const jobsOn = jobs.some(j => j.live);
    totals.orphans = 0;
    rows.forEach(r => r.all.forEach(k => {
      k.orphan = jobsOn && k.box && k.state === "doing" && !claims.has(k);
      if (k.orphan) totals.orphans++;
    }));
    return { live, rows, groups, jobs, claims, totals, q, hits };
  }

  async function loadBoard(force) {
    if (S.boardBusy && !force) return;
    S.boardBusy = true;
    const touched = new Set();                  // specs moved while this read is in flight
    S.touched = touched;
    const [t, j] = await Promise.all([
      jf("/tasks").then(d => ({ live: true, files: (d && d.files) || {} }), e => ({ live: false, files: {}, why: e.status })),
      jf("/jobs").then(d => (d && d.jobs) || {}, () => ({})),
    ]);
    if (S.touched === touched) S.touched = null;
    // a re-read that fails keeps what's on screen instead of dropping to the snapshot
    if (force && S.tasks && S.tasks.live && !t.live) toast("Couldn't re-read tasks.md — showing what was loaded", true);
    else {
      // the read may predate a move made meanwhile: keep those specs as the board has them
      if (t.live && S.tasks && S.tasks.live) touched.forEach(id => { if (id in S.tasks.files) t.files[id] = S.tasks.files[id]; });
      S.tasks = t;
    }
    S.jobs = j;
    S.boardBusy = false;
    render();
  }

  // Byte-faithful edit of one line, mirroring the server: only the bracketed character changes.
  function lineAt(raw, line) {
    let s = 0;
    for (let k = 1; k < line; k++) { const j = raw.indexOf("\n", s); if (j < 0) return null; s = j + 1; }
    let e = raw.indexOf("\n", s);
    if (e < 0) e = raw.length;
    let t = raw.slice(s, e);
    if (t.endsWith("\r")) t = t.slice(0, -1);
    return { start: s, text: t };
  }
  function flipBox(raw, line, ch) {
    const L = lineAt(raw, line);
    if (!L) return null;
    const m = L.text.match(/^(\s*(?:[-*+]|\d+[.)])\s+\[)[ xX~]\]/);
    if (!m) return null;
    const pos = L.start + m[1].length;
    return { out: raw.slice(0, pos) + ch + raw.slice(pos + 1), expect: L.text };
  }

  async function moveCard(spec, line, to) {
    if (!editable() || !(S.tasks && S.tasks.live) || !BOX[to]) return;
    const raw = S.tasks.files[spec];
    if (raw == null) return;
    const f = flipBox(raw, line, BOX[to]);
    if (!f || f.out === raw) return;
    S.tasks.files[spec] = f.out;                      // optimistic: the card moves now
    if (S.touched) S.touched.add(spec);
    const card = (parsedFor(spec, raw).flatMap(s => s.cards).find(k => k.line === line)) || {};
    S.focusCard = spec + "|" + line + "|" + (card.si == null ? "" : card.si);
    render();
    try { await post("/task", { node: spec, line, expect: f.expect, to: BOX[to] }); }
    catch (e) {
      S.tasks.files[spec] = raw;
      if (e.status === 409) { toast("That tasks.md changed on disk — re-reading the board", true); await loadBoard(true); }
      else toast("Couldn't move it: " + e.message, true);
      render();
    }
  }
  function nudge(el, d) {
    const to = COLS[COLS.indexOf(el.dataset.state) + d];
    if (to) moveCard(el.dataset.spec, +el.dataset.line, to);
  }
  const bOpen = (key, dflt) => (Object.prototype.hasOwnProperty.call(S.bOpen, key) ? !!S.bOpen[key] : dflt);
  const saveBOpen = () => { try { LS.setItem(LS_BOPEN, JSON.stringify(S.bOpen)); } catch (e) { /* storage full or blocked */ } };
  const saveBOpts = () => { try { LS.setItem(LS_BOPTS, JSON.stringify(S.bOpts)); } catch (e) { /* storage blocked */ } };
  function setAll(v) {
    boardModel().rows.forEach(r => {
      if (!r.secs.length) return;
      S.bOpen["s:" + r.id] = v;
      if (r.secs.length > 1) r.secs.forEach(s => { S.bOpen["c:" + r.id + ":" + s.path] = v; });
    });
    saveBOpen(); render();
  }
  function goSpec(id) {
    S.bOpen["s:" + id] = true; saveBOpen();
    if (S.tab !== "all" || S.view !== "board") { S.tab = "all"; S.view = "board"; persist(); }
    render();
    const el = root.querySelector('[id="b-' + CSS.escape(id) + '"]');
    if (el) el.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  async function removeReq(id) {
    try {
      const res = await post("/request", { remove: id });
      if (res.requests) S.data.requests = res.requests;
    } catch (e) { toast("Remove failed: " + e.message, true); }
    render();
  }

  /* ---------------- rendering ---------------- */
  let host, root;

  function css() {
    return `<style>
      :host { all: initial; }
      * { box-sizing: border-box; margin: 0; padding: 0; }
      .wrap { --bg:#0d1117; --panel:#161b22; --panel2:#1c2129; --border:#30363d; --text:#e6edf3;
        --dim:#8b949e; --red:#ff7b72; --amber:#ffa657; --green:#7ee787; --blue:#79c0ff;
        --violet:#d2a8ff; --teal:#56d4dd;
        font-family: system-ui, -apple-system, "Segoe UI", sans-serif; font-size: 13px; color: var(--text); }
      .mono { font-family: ui-monospace, SFMono-Regular, Consolas, Menlo, monospace; }
      .pill { position: fixed; right: 16px; bottom: 16px; z-index: 2147483000; display: flex; align-items: center;
        gap: 7px; padding: 8px 13px; border-radius: 999px; background: #161b22ee; color: #e6edf3;
        border: 1px solid #30363d; font: 600 12.5px system-ui, sans-serif; cursor: pointer;
        box-shadow: 0 4px 18px rgba(0,0,0,.45); backdrop-filter: blur(4px); }
      .pill:hover { border-color: #8b949e; }
      .dot { width: 8px; height: 8px; border-radius: 50%; }
      .rbadge { min-width: 17px; height: 17px; padding: 0 4px; border-radius: 9px; background: var(--amber);
        color: #0d1117; font-size: 10.5px; font-weight: 700; display: flex; align-items: center; justify-content: center; }
      .drawer { position: fixed; top: 0; right: 0; bottom: 0; z-index: 2147482999; width: min(440px, 96vw);
        background: var(--bg); border-left: 1px solid var(--border); display: flex; flex-direction: column;
        box-shadow: -12px 0 40px rgba(0,0,0,.5); animation: slidein .18s ease-out; }
      .drawer.wide { width: min(760px, 98vw); }
      /* standalone: the panel IS the page — centred column, no overlay chrome */
      .drawer.solo { position: static; width: 100%; max-width: 1000px; margin: 0 auto; height: 100vh;
        border-left: 1px solid var(--border); border-right: 1px solid var(--border);
        box-shadow: none; animation: none; }
      .drawer.solo .body { padding: 18px 22px 28px; }
      .drawer.solo.wide { max-width: 1000px; }
      @keyframes slidein { from { transform: translateX(30px); opacity: 0; } to { transform: none; opacity: 1; } }
      .hd { display: flex; align-items: center; gap: 8px; padding: 11px 14px; border-bottom: 1px solid var(--border);
        background: var(--panel); }
      .hd .ttl { font-weight: 700; font-size: 13.5px; }
      .route { font-size: 11px; color: var(--dim); background: var(--panel2); border: 1px solid var(--border);
        padding: 2px 8px; border-radius: 999px; max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .x { margin-left: auto; cursor: pointer; color: var(--dim); font-size: 16px; padding: 2px 6px; border-radius: 6px; }
      .x:hover { color: var(--text); background: var(--panel2); }
      .tabs { display: flex; border-bottom: 1px solid var(--border); background: var(--panel); }
      .tab { flex: 1; text-align: center; padding: 8px 4px; font-size: 12px; font-weight: 600; color: var(--dim);
        cursor: pointer; border-bottom: 2px solid transparent; }
      .tab.on { color: var(--text); border-bottom-color: var(--blue); }
      .tab:hover { color: var(--text); }
      .body { flex: 1; overflow-y: auto; padding: 13px 14px 20px; }
      .card { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 12px; }
      .ntitle { font-size: 15px; font-weight: 700; margin-bottom: 6px; }
      .chips { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 8px; }
      .chip { font-size: 10.5px; font-weight: 600; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--border);
        background: var(--panel2); color: var(--dim); }
      .chip .cd { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 4px; }
      .sum { color: var(--dim); font-size: 12.5px; line-height: 1.5; }
      .meta { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 9px; font-size: 11.5px; color: var(--dim); }
      .meta b { color: var(--text); font-weight: 600; }
      .deps { margin-top: 8px; display: flex; flex-wrap: wrap; gap: 4px; }
      .dep { font-size: 10.5px; padding: 2px 7px; border-radius: 6px; background: var(--panel2);
        border: 1px solid var(--border); color: var(--blue); cursor: pointer; }
      .dep:hover { border-color: var(--blue); }
      .acts { display: flex; gap: 6px; margin: 11px 0; }
      .abtn { flex: 1; padding: 7px 4px; border-radius: 8px; border: 1px solid var(--border); background: var(--panel);
        color: var(--text); font: 600 11.5px system-ui, sans-serif; cursor: pointer; }
      .abtn:hover { border-color: var(--dim); background: var(--panel2); }
      .acap { font-size: 10.5px; color: var(--dim); line-height: 1.45; margin: -3px 0 12px; }
      .sec { border: 1px solid var(--border); border-radius: 10px; margin-bottom: 11px; overflow: hidden; }
      .sech { display: flex; align-items: center; gap: 7px; padding: 9px 11px; background: var(--panel); cursor: pointer; }
      .sech .n { font-weight: 700; font-size: 12.5px; }
      .sech .cnt { font-size: 10.5px; color: var(--dim); }
      .caret { color: var(--dim); font-size: 10px; }
      .secsub { padding: 0 11px 8px; font-size: 11px; color: var(--dim); line-height: 1.45; background: var(--panel); }
      .items { list-style: none; }
      .items li { padding: 7px 11px 7px 13px; font-size: 12px; line-height: 1.5; border-top: 1px solid var(--border); }
      .items.inv li { border-left: 3px solid var(--red); }
      .items.flr li { border-left: 3px solid var(--violet); }
      .items li.empty { color: var(--dim); font-style: italic; border-left-color: var(--border); }
      .c-kw { color: var(--red); font-weight: 700; }
      .c-str { color: var(--green); }
      .c-num { color: var(--amber); }
      .c-code { color: var(--blue); background: #79c0ff14; padding: 0 3px; border-radius: 4px; }

      /* ── the editor: a <pre> highlighter sitting exactly under a transparent-text
         <textarea>, so typing stays completely native — no caret tricks, no lost
         undo history. Every metric below MUST match between the two layers or the
         colours drift off the text. ───────────────────────────────────────────── */
      .edbar { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; flex-wrap: wrap; }
      .edbar .grp { display: flex; border: 1px solid var(--border); border-radius: 7px; overflow: hidden; }
      .edbar .grp button { padding: 5px 9px; background: var(--panel); color: var(--dim); border: none;
        border-right: 1px solid var(--border); font: 600 11px system-ui, sans-serif; cursor: pointer; }
      .edbar .grp button:last-child { border-right: none; }
      .edbar .grp button.on { background: var(--panel2); color: var(--text); }
      .edbar .grp button:hover { color: var(--text); }
      .ebtn { padding: 6px 12px; border-radius: 7px; border: 1px solid var(--border); background: var(--panel);
        color: var(--text); font: 600 11.5px system-ui, sans-serif; cursor: pointer; }
      .ebtn:hover { border-color: var(--dim); background: var(--panel2); }
      .ebtn.primary { background: var(--green); color: #0d1117; border-color: var(--green); }
      .ebtn.primary:disabled { opacity: .55; cursor: default; }
      .ebtn.ghost { color: var(--dim); }
      .edbar .sp { margin-left: auto; }
      .dirty { font: 500 10.5px/1 var(--f-mono, ui-monospace); color: var(--amber); }
      .ed { position: relative; border: 1px solid var(--border); border-radius: 8px; background: #0a0e14;
        overflow: hidden; }
      .ed textarea, .ed pre { margin: 0; padding: 12px 13px; border: 0;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: var(--fs, 12.5px); line-height: 1.62; tab-size: 2;
        white-space: pre-wrap; overflow-wrap: break-word; word-break: normal; }
      .ed pre { position: absolute; inset: 0; overflow: auto; color: #c9d1d9; pointer-events: none; }
      .ed textarea { position: relative; width: 100%; height: var(--eh, 56vh); display: block;
        background: transparent; color: transparent; caret-color: var(--text); resize: vertical;
        overflow: auto; outline: none; }
      .ed textarea::selection { background: #31507a; color: transparent; }
      .h-title { color: #f0f0f8; font-weight: 700; }
      .h-sec-inv { color: var(--red); font-weight: 700; }
      .h-sec-flr { color: var(--violet); font-weight: 700; }
      .h-sec-x { color: var(--blue); font-weight: 700; }
      .h-cap { color: #6e7b8a; font-style: italic; }
      .h-bul { color: #4d5866; }
      .h-inv { color: #ffd7d2; }
      .h-flr { color: #e6d6ff; }
      .h-x { color: #c9d1d9; }
      .edhelp { font-size: 10.5px; color: var(--dim); line-height: 1.5; margin-top: 8px; }
      .edhelp code { color: var(--blue); font-family: ui-monospace, Consolas, monospace; }

      .search { width: 100%; padding: 8px 11px; border-radius: 8px; border: 1px solid var(--border); background: var(--panel);
        color: var(--text); font: 12.5px system-ui, sans-serif; margin-bottom: 11px; }
      .search:focus { outline: none; border-color: var(--blue); }
      .rgrp { margin-bottom: 4px; }
      .rgh { font-size: 11px; font-weight: 700; color: var(--dim); text-transform: uppercase; letter-spacing: .04em;
        padding: 8px 2px 4px; }
      .nrow { display: flex; align-items: center; gap: 8px; padding: 6px 9px; border-radius: 8px; cursor: pointer; }
      .nrow:hover { background: var(--panel); }
      .nrow .ki { color: var(--dim); width: 14px; text-align: center; }
      .nrow .nt { flex: 1; font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .nrow .tag { font-size: 9.5px; font-weight: 700; color: var(--dim); border: 1px solid var(--border);
        border-radius: 5px; padding: 1px 5px; }
      .nrow .tag.sp { color: var(--green); border-color: #7ee78744; }
      .req { display: flex; gap: 9px; padding: 9px 10px; border: 1px solid var(--border); border-radius: 9px;
        margin-bottom: 7px; background: var(--panel); align-items: flex-start; }
      .req .achip { font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 999px; border: 1px solid var(--border);
        text-transform: uppercase; letter-spacing: .03em; white-space: nowrap; }
      .req .rb { flex: 1; min-width: 0; }
      .req .rt { font-size: 12px; font-weight: 600; }
      .req .rm { font-size: 10.5px; color: var(--dim); margin-top: 2px; word-break: break-word; }
      .req .del { color: var(--dim); cursor: pointer; padding: 1px 5px; border-radius: 5px; }
      .req .del:hover { color: var(--red); background: var(--panel2); }
      .note { margin-top: 12px; }
      .note textarea { width: 100%; min-height: 64px; background: var(--panel); color: var(--text);
        border: 1px solid var(--border); border-radius: 8px; padding: 8px; font: 12px system-ui, sans-serif; resize: vertical; }
      .empty-tab { color: var(--dim); font-size: 12.5px; text-align: center; padding: 26px 12px; line-height: 1.6; }
      .ft { padding: 7px 14px; border-top: 1px solid var(--border); background: var(--panel); font-size: 10px;
        color: var(--dim); display: flex; gap: 6px; align-items: center; }
      .toast { position: fixed; right: 16px; bottom: 62px; z-index: 2147483001; max-width: 340px; padding: 9px 13px;
        border-radius: 9px; background: var(--panel2); border: 1px solid var(--green); color: var(--text);
        font: 12px system-ui, sans-serif; box-shadow: 0 6px 22px rgba(0,0,0,.5); animation: slidein .15s ease-out; }
      .toast.bad { border-color: var(--red); }
      .errbox { border: 1px solid var(--red); border-radius: 10px; padding: 13px; font-size: 12.5px; line-height: 1.6;
        color: var(--dim); background: var(--panel); }
      .errbox b { color: var(--red); }
      .errbox code { color: var(--blue); font-family: ui-monospace, Consolas, monospace; font-size: 11.5px; }
      .link { color: var(--blue); cursor: pointer; font-weight: 600; }
      /* ── the board ─────────────────────────────────────────────── */
      .drawer.solo.board { max-width: 1320px; }
      .bdbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px; }
      .bdbar .sp { flex: 1; }
      .seg { display: flex; flex: none; border: 1px solid var(--border); border-radius: 7px; overflow: hidden; }
      .seg button { padding: 6px 12px; background: var(--panel); color: var(--dim); border: none;
        border-right: 1px solid var(--border); font: 600 11.5px system-ui, sans-serif; cursor: pointer; }
      .seg button:last-child { border-right: none; }
      .seg button.on { background: var(--panel2); color: var(--text); }
      .search.sm { width: auto; flex: 1; min-width: 150px; margin: 0; padding: 6px 10px; }
      [role=button]:focus-visible, [role=checkbox]:focus-visible, .dpill:focus-visible, .lnk:focus-visible { outline: 2px solid var(--blue); outline-offset: 1px; border-radius: 5px; }
      .chk { display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--dim); cursor: pointer; user-select: none; }
      .chk .box { width: 12px; height: 12px; border: 1px solid var(--dim); border-radius: 3px; }
      .chk .box.on { background: var(--blue); border-color: var(--blue); }
      .wipc { display: flex; align-items: center; gap: 4px; font-size: 11.5px; color: var(--dim); }
      .wipc button { width: 20px; height: 20px; padding: 0; border-radius: 5px; border: 1px solid var(--border);
        background: var(--panel); color: var(--text); font: 600 12px system-ui, sans-serif; line-height: 1; cursor: pointer; }
      .wipc b { min-width: 16px; text-align: center; color: var(--text); font-variant-numeric: tabular-nums; }
      .lnk { background: none; border: none; padding: 2px 4px; color: var(--blue); font: 600 11.5px system-ui, sans-serif; cursor: pointer; }
      .bdsum { margin: -3px 0 11px; font-size: 11px; color: var(--dim); }
      .bdsum b { color: var(--amber); }
      .jobs { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 8px; margin-bottom: 12px; }
      .jobs-empty { margin-bottom: 12px; padding: 9px 11px; border: 1px dashed var(--border); border-radius: 9px;
        font-size: 11.5px; line-height: 1.5; color: var(--dim); }
      .jobs-empty code, .jm code { font: 11px ui-monospace, Consolas, monospace; color: var(--blue); }
      .job { border: 1px solid var(--border); border-left: 3px solid var(--jc); border-radius: 9px; background: var(--panel); padding: 8px 10px; }
      .job.fin { opacity: .7; }
      .jh { display: flex; align-items: center; gap: 7px; cursor: pointer; }
      .jtag, .jbadge { flex: none; padding: 1px 6px; border-radius: 5px; background: var(--jc); color: #0d1117;
        font: 700 10px ui-monospace, Consolas, monospace; }
      .jt { flex: 1; min-width: 0; font-weight: 700; font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .jp { font: 600 11px ui-monospace, Consolas, monospace; color: var(--dim); font-variant-numeric: tabular-nums; }
      .jbar { height: 3px; margin: 7px 0 6px; border-radius: 2px; background: var(--border); overflow: hidden; }
      .jbar i { display: block; height: 100%; background: var(--jc); }
      .jm { display: flex; flex-wrap: wrap; gap: 6px; font-size: 10.5px; color: var(--dim); }
      .jflag { color: var(--red); }
      .jnow { margin-top: 5px; font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .jnow b { color: var(--amber); font-weight: 600; }
      .jplan { margin: 8px 0 0; padding: 7px 0 0 24px; border-top: 1px solid var(--border); font-size: 11.5px; line-height: 1.55; }
      .ji { margin: 2px 0; }
      .ji.done { color: var(--dim); }
      .jg { display: inline-block; width: 15px; color: var(--dim); }
      .ji.doing .jg { color: var(--amber); }
      .ji.done .jg { color: var(--green); }
      .jspec { margin-left: 6px; padding: 0 5px; border: 1px solid var(--border); border-radius: 4px; font-size: 10px; color: var(--blue); cursor: pointer; white-space: nowrap; }
      .jspec.miss { color: var(--red); cursor: help; }
      .jdrift { margin-left: 6px; font-size: 10px; color: var(--amber); white-space: nowrap; }
      .jfin { margin: -4px 0 12px; }
      .bd { border: 1px solid var(--border); border-radius: 10px; overflow-x: auto; }
      .bdi { min-width: 640px; }
      .br { display: grid; grid-template-columns: minmax(210px, 1.7fr) repeat(3, minmax(0, 1fr)); border-top: 1px solid var(--border); }
      .br > div { min-width: 0; padding: 7px 9px; }
      .br.room { border-top: none; }
      .br.room > div { padding: 13px 9px 5px; font: 700 10.5px system-ui, sans-serif; letter-spacing: .06em;
        text-transform: uppercase; color: var(--dim); }
      .br.room .ch { text-align: center; font-weight: 600; letter-spacing: .04em; }
      .br.room .ch.doing { color: var(--amber); }
      .br .lab { display: flex; align-items: center; gap: 7px; }
      .br .lab[data-act] { cursor: pointer; }
      .car { flex: none; width: 10px; font-size: 9px; color: var(--dim); }
      .br.spec { background: var(--panel); }
      .br.spec:hover { background: var(--panel2); }
      .br.spec .t { min-width: 0; font-size: 12.5px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .br.spec.act .t::before { content: ""; display: inline-block; width: 6px; height: 6px; margin-right: 6px;
        border-radius: 50%; background: var(--amber); vertical-align: 1px; }
      .br .open { flex: none; margin-left: auto; padding: 0 5px; border-radius: 4px; font-size: 11px; color: var(--dim); cursor: pointer; }
      .br .open:hover { color: var(--blue); background: var(--bg); }
      .br .tg { flex: none; padding: 0 5px; border: 1px solid var(--border); border-radius: 4px; font-size: 9.5px; color: var(--amber); }
      .br.bsec .lab { padding-left: 22px; }
      .br.bsec .st { min-width: 0; font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .num { align-self: center; text-align: center; font: 600 12px ui-monospace, Consolas, monospace; font-variant-numeric: tabular-nums; }
      .num.z { color: var(--dim); opacity: .4; }
      .num.over { color: var(--red); }
      .stc { padding: 2px 7px; border: 1px dashed var(--border); border-radius: 999px; font: 600 10px system-ui, sans-serif; color: var(--dim); }
      .br.cards { background: var(--bg); border-top: 1px dashed var(--border); }
      .br.cards > div { padding: 6px; }
      .kcell { display: flex; flex-direction: column; gap: 5px; min-height: 30px; border-radius: 7px; }
      .kcell.over { background: #79c0ff12; outline: 1px dashed var(--blue); outline-offset: -2px; }
      .kc { position: relative; padding: 6px 8px; border: 1px solid var(--border); border-radius: 7px;
        background: var(--panel2); font-size: 11.5px; line-height: 1.42; color: var(--text); }
      .kc[draggable="true"] { cursor: grab; }
      .kc[data-state="doing"] { border-left: 3px solid var(--amber); }
      .kc[data-state="done"] { color: var(--dim); }
      .kc.free { border-style: dashed; background: transparent; }
      .kc.sub { margin-left: 10px; }
      .kc.clash { border-color: var(--red); }
      .kc.orphan { border-left-style: dotted; }
      .orph { color: var(--amber); cursor: help; }
      .kc.lift { opacity: .4; }
      .kc:focus { outline: 2px solid var(--blue); outline-offset: 1px; }
      .kc .kt { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
      .kc .kb { display: inline-flex; gap: 3px; margin-right: 5px; vertical-align: 1px; }
      .kc code { font: 11px ui-monospace, Consolas, monospace; color: var(--blue); }
      .kc .mv { position: absolute; top: 3px; right: 3px; display: none; gap: 2px; }
      .kc:hover .mv, .kc:focus .mv, .kc:focus-within .mv { display: flex; }
      .kc .mv button { width: 18px; height: 18px; padding: 0; border: 1px solid var(--border); border-radius: 4px;
        background: var(--bg); color: var(--text); font-size: 8px; line-height: 1; cursor: pointer; }
      .kc .mv button:hover { border-color: var(--blue); color: var(--blue); }
      .dpill { font: inherit; background: none; align-self: flex-start; padding: 3px 9px; border: 1px solid var(--border); border-radius: 999px;
        font-size: 11px; color: var(--green); cursor: pointer; }
      @media (prefers-reduced-motion: reduce) { .drawer, .toast { animation: none; } }
    </style>`;
  }

  const secState = { inv: true, flair: true };   // collapsed toggles (session-only)

  function nodeCard(n) {
    const v = n.verification;
    const todo = n.todo || {};
    const deps = (n.dependsOn || []).filter(id => byId()[id]);
    return `<div class="card">
      <div class="ntitle">${esc(n.title)}</div>
      <div class="chips">
        <span class="chip"><span class="cd" style="background:${ST_COLOR[n.status] || "var(--dim)"}"></span>${esc(n.status)}</span>
        <span class="chip">${KIND_ICON[n.kind] || ""} ${esc(n.kind)}</span>
        ${n.room ? `<span class="chip">${esc(n.room)}</span>` : ""}
        <span class="chip" style="${specd(n) ? "color:var(--green)" : ""}">${specd(n) ? "✓ spec'd" : "○ stub"}</span>
      </div>
      ${n.summary ? `<div class="sum">${esc(n.summary)}</div>` : ""}
      <div class="meta">
        <span>${v ? `<b>${v.passing}/${v.total}</b> checks` : "no contract yet"}</span>
        <span>todo <b>${(todo.doing || []).length}</b> doing · <b>${(todo.next || []).length}</b> next</span>
        ${deps.length ? `<span>needs <b>${deps.length}</b></span>` : ""}
      </div>
      ${deps.length ? `<div class="deps">${deps.map(id =>
        `<span class="dep" data-act="pick" data-id="${esc(id)}">${esc(byId()[id].title)}</span>`).join("")}</div>` : ""}
    </div>`;
  }

  function readSection(key, n) {
    const isInv = key === "inv";
    const items = isInv ? (n.invariants || []) : flairOf(n);
    const open = secState[key];
    const meta = isInv
      ? { icon: "🔒", name: "Invariants", cls: "inv", sub: "The non-negotiables. Rules this page must never break — Claude treats these as law." }
      : { icon: "🎨", name: "Flair", cls: "flr", sub: "Claude's choices — things it decided that you never asked for. Edit freely; nothing sacred here." };
    return `<div class="sec">
      <div class="sech" data-act="fold" data-key="${key}">
        <span class="caret">${open ? "▼" : "▶"}</span><span>${meta.icon}</span>
        <span class="n">${meta.name}</span><span class="cnt">${items.length}</span>
      </div>
      ${open ? `<div class="secsub">${meta.sub}</div>
      <ul class="items ${meta.cls}">${items.length
        ? items.map(i => `<li>${hl(i)}</li>`).join("")
        : `<li class="empty">${isInv ? "None pinned yet." : "Nothing here yet."}</li>`}</ul>` : ""}
    </div>`;
  }

  const SIZES = [["S", 11.5], ["M", 12.5], ["L", 14.5], ["XL", 17]];

  function editorView(n) {
    return `<div class="edbar">
        <div class="grp">${SIZES.map(([lbl, px]) =>
          `<button data-act="fs" data-px="${px}" class="${S.fs === px ? "on" : ""}">${lbl}</button>`).join("")}</div>
        <button class="ebtn" data-act="copy" title="Copy the whole spec — paste it straight into Claude Code">copy</button>
        <span class="sp"></span>
        ${S.dirty ? `<span class="dirty">unsaved</span>` : ""}
        <button class="ebtn ghost" data-act="cancel">cancel</button>
        <button class="ebtn primary" data-act="save" ${S.saving ? "disabled" : ""}>${S.saving ? "saving…" : "save"}</button>
      </div>
      <div class="ed" id="ed" style="--fs:${S.fs}px">
        <pre id="hl" aria-hidden="true"></pre>
        <textarea id="md" spellcheck="false"></textarea>
      </div>
      <p class="edhelp">
        Two headings carry the meaning: <code>## MUST NEVER CHANGE</code> → invariants
        (<code>requirements.md</code>), <code>## CAN CHANGE</code> → flair (<code>design.md</code>).
        One bullet per item. ${specd(n) ? "" : "This node has no spec yet — saving queues the text for Claude instead of writing files."}
      </p>`;
  }

  function pageTab() {
    const n = cur();
    if (!n) {
      if (STANDALONE) return `<div class="empty-tab">No spec picked yet.<br><br>
        Choose one from <span class="link" data-act="tab" data-tab="all">All specs</span> —
        ${nodes().length} nodes, grouped by room.</div>`;
      return `<div class="empty-tab">No node matches <b>${esc(location.pathname)}</b> yet.<br><br>
        Pick one from <span class="link" data-act="tab" data-tab="all">All specs</span>, map it permanently in
        <span class="mono">.github/scaffolding/routes.json</span>, or ask Claude to chart it:</div>
        <div class="acts"><button class="abtn" data-act="req-cover">📸 Cover this page</button>
        <button class="abtn" data-act="req-spec">📝 Spec it</button></div>
        <div class="acap">Buttons don't call any AI — they queue a request Claude picks up next session.</div>`;
    }
    if (S.editing) return editorView(n);
    const auto = !S.nodeId;
    return `
      <div style="display:flex;align-items:center;margin-bottom:8px;font-size:11px;color:var(--dim)">
        ${STANDALONE ? esc(n.id) : (auto ? "matched to this route" : "picked manually")}
        <span class="link" style="margin-left:auto" data-act="tab" data-tab="all">${
          STANDALONE ? "all specs ›" : "change ›"}</span>
      </div>
      ${nodeCard(n)}
      <div class="acts">
        <button class="abtn" data-act="req-cover" title="Snapshot how it behaves today into a contract">📸 Cover</button>
        <button class="abtn" data-act="req-verify" title="Re-run its checkpoints">✅ Verify</button>
        <button class="abtn" data-act="req-spec" title="Write a full contract">📝 Spec it</button>
      </div>
      <div class="acap">These queue a request for Claude's next session — no AI is called now.</div>
      <div class="acts">
        <button class="abtn" data-act="edit" style="flex:2">✏️ Edit spec</button>
        <button class="abtn" data-act="copy-read" title="Copy the spec as Markdown">⧉ Copy</button>
      </div>
      ${readSection("inv", n)}
      ${readSection("flair", n)}`;
  }

  function allTab() {
    return `<div class="bdbar">
        <div class="seg">${[["board", "Board"], ["list", "List"]].map(([v, l]) =>
          `<button data-act="b-view" data-v="${v}" class="${S.view === v ? "on" : ""}">${l}</button>`).join("")}</div>
        <input class="search sm" id="q" placeholder="Search ${nodes().length} specs and their items…" value="${esc(S.q)}" data-act="q">
      </div>` + (S.view === "list" ? listView() : boardView());
  }

  function boardView() {
    if (S.tasks === undefined || S.jobs === undefined) loadBoard();
    const M = boardModel(), o = S.bOpts;
    const canMove = editable() && M.live;
    return `<div class="bdbar">
        <span class="chk" data-act="b-opt" data-k="activeOnly" tabindex="0" role="checkbox" aria-checked="${!!o.activeOnly}"><span class="box${o.activeOnly ? " on" : ""}"></span>Active only</span>
        <span class="chk" data-act="b-opt" data-k="showDone" tabindex="0" role="checkbox" aria-checked="${!!o.showDone}"><span class="box${o.showDone ? " on" : ""}"></span>Show done</span>
        <span class="wipc" title="Flag a feature with more than this many items in progress">WIP limit
          <button data-act="b-wip" data-d="-1" aria-label="Lower the WIP limit">−</button><b>${o.wip}</b><button data-act="b-wip" data-d="1" aria-label="Raise the WIP limit">+</button></span>
        <span class="sp"></span>
        <button class="lnk" data-act="b-all" data-v="1">Expand all</button>
        <button class="lnk" data-act="b-all" data-v="0">Collapse all</button>
        <button class="lnk" data-act="b-reload" title="Re-read every tasks.md and job file">↻</button>
      </div>
      <div class="bdsum">${M.q ? `<b>${M.hits}</b> item${M.hits === 1 ? "" : "s"} match “${esc(S.q.trim())}” · ` : ""}${M.totals.items} items · <b>${M.totals.doing}</b> in progress${M.totals.orphans
        ? ` <span class="orph" title="Marked in progress in tasks.md, but no active job claims them — stale, or held by a thread that isn't using jobs">(${M.totals.orphans} with no thread)</span>` : ""} · ${M.totals.active} feature${M.totals.active === 1 ? "" : "s"} active · ${
        S.tasks === undefined ? "reading tasks…" : M.live ? "live from tasks.md" : "snapshot from FEATURE_TREE.json"}${
        canMove ? " · drag a card, or focus it and press ← →" : M.live ? " · read-only" : ""}</div>
      ${jobsStrip(M)}${featureGrid(M, canMove)}`;
  }

  function jobsStrip(M) {
    if (!M.jobs.length) return M.live ? `<div class="jobs-empty">No jobs yet. When a Claude thread takes on work, it writes its numbered plan
      to <code>.github/jobs/</code> and it appears here — one card per thread, so you can see what each one is doing.</div>` : "";
    const live = M.jobs.filter(j => j.live), fin = M.jobs.filter(j => !j.live);
    let h = live.length ? `<div class="jobs">${live.map(jobCard).join("")}</div>` : "";
    if (fin.length) {
      const open = bOpen("jobs:fin", false);
      h += `<div class="jfin"><button class="lnk" data-act="b-tog" data-key="jobs:fin" data-open="${open ? 1 : 0}" aria-expanded="${open}">${open ? "▼" : "▶"} ${
        fin.length} finished job${fin.length === 1 ? "" : "s"}</button></div>${open ? `<div class="jobs">${fin.map(jobCard).join("")}</div>` : ""}`;
    }
    return h;
  }

  function jobCard(j) {
    const k = "job:" + j.id, open = bOpen(k, false), total = j.items.length;
    const flags = [];
    if (j.stale) flags.push(`<span class="jflag" title="No update in over a day — the thread may have stopped mid-job">stale</span>`);
    if (j.doing.length > 1) flags.push(`<span class="jflag" title="A thread works one item at a time">${j.doing.length} in progress</span>`);
    const drift = j.items.filter(it => it.drift).length, lost = j.items.filter(it => it.missing).length;
    if (drift) flags.push(`<span class="jflag" title="tasks.md disagrees with the job on ${drift} item${drift === 1 ? "" : "s"}">${drift} out of step</span>`);
    if (lost) flags.push(`<span class="jflag" title="${lost} item${lost === 1 ? "" : "s"} name a spec item that can't be found">${lost} unlinked</span>`);
    return `<div class="job${j.live ? "" : " fin"}" style="--jc:${j.color}">
      <div class="jh" data-act="b-tog" data-key="${esc(k)}" data-open="${open ? 1 : 0}" tabindex="0" role="button" aria-expanded="${open}" title="${open ? "Hide" : "Show"} the plan">
        <span class="jtag">${esc(j.tag)}</span><span class="jt">${esc(j.title)}</span><span class="jp">${j.done}/${total}</span></div>
      <div class="jbar"><i style="width:${total ? Math.round(100 * j.done / total) : 0}%"></i></div>
      <div class="jm"><span>${esc(j.thread || "thread not named")}</span>${j.status !== "active" ? `<span>· ${esc(j.status)}</span>` : ""}${
        j.mtime ? `<span>· ${timeAgo(j.mtime)}</span>` : ""}${flags.join("")}</div>
      ${j.live && j.now ? `<div class="jnow"><b>${j.now.state === "doing" ? "Now" : "Next"}</b> ${j.now.n}. ${esc(j.now.text)}</div>` : ""}
      ${open ? `<ol class="jplan">${j.items.map(jobItem).join("")}</ol>` : ""}
    </div>`;
  }

  function jobItem(it) {
    const g = it.state === "done" ? "✓" : it.state === "doing" ? "◐" : "○";
    const where = !it.spec ? "" : it.link
      ? `<span class="jspec" data-act="b-go" data-id="${esc(it.spec)}" tabindex="0" role="button" title="Show it on the board">${esc(it.spec)}</span>`
      : `<span class="jspec miss" title="${esc(it.missing === "spec" ? "No spec called " + it.spec
        : it.missing === "ambiguous" ? "Matches more than one item in " + it.spec + "/tasks.md — quote more of its text"
        : "Not found in " + it.spec + "/tasks.md — renamed or removed?")}">${esc(it.spec)} ?</span>`;
    const drift = it.drift ? `<span class="jdrift" title="The job says ${COL_LABEL[it.state].toLowerCase()}; tasks.md says ${COL_LABEL[it.drift].toLowerCase()}">tasks.md: ${COL_LABEL[it.drift].toLowerCase()}</span>` : "";
    return `<li class="ji ${it.state}" value="${it.n}"><span class="jg">${g}</span>${inlineCode(it.text)}${where}${drift}</li>`;
  }

  function featureGrid(M, canMove) {
    if (!M.groups.length) return `<div class="empty-tab">${S.bOpts.activeOnly ? "Nothing is in progress right now."
      : S.q ? `Nothing matches "${esc(S.q)}".` : "No specs with tasks yet."}</div>`;
    let h = `<div class="bd"><div class="bdi">`;
    M.groups.forEach(g => {
      h += `<div class="br room"><div class="lab">${esc(g.title)}</div>${COLS.map(c => `<div class="ch ${c}">${COL_LABEL[c]}</div>`).join("")}</div>`;
      g.rows.forEach(r => { h += specRows(r, M, canMove); });
    });
    return h + `</div></div>`;
  }

  function specRows(r, M, canMove) {
    const id = r.id, n = r.n, has = r.secs.length > 0;
    const found = !!M.q && r.hits > 0;
    const sk = "s:" + id, open = has && (found || bOpen(sk, r.count.doing > 0));
    const over = r.count.doing > S.bOpts.wip;
    const here = M.jobs.filter(j => j.live && j.items.some(it => it.link && it.link.spec === id));
    let h = `<div class="br spec${r.active ? " act" : ""}" id="b-${esc(id)}">
      <div class="lab"${has ? ` data-act="b-tog" data-key="${esc(sk)}" data-open="${open ? 1 : 0}" tabindex="0" role="button" aria-expanded="${open}"` : ""}>
        <span class="car">${has ? (open ? "▼" : "▶") : ""}</span>
        <span class="t" title="${esc(id)}">${esc(n.title || id)}</span>
        ${here.map(j => `<span class="jbadge" style="--jc:${j.color}" title="${esc(j.tag + " · " + j.title)}">${esc(j.tag)}</span>`).join("")}
        ${n._new ? `<span class="tg" title="Has a tasks.md but isn't in FEATURE_TREE.json yet — run /feature-tree">new</span>` : ""}
        <span class="open" data-act="pick" data-id="${esc(id)}" title="Open this spec">↗</span>
      </div>${COLS.map(c => {
        if (!has) return `<div class="num">${r.fallback === c ? `<span class="stc" title="No task list — placed by its status">${esc(n.status || "planned")}</span>` : ""}</div>`;
        const v = r.count[c], hot = c === "doing" && over;
        return `<div class="num${v ? "" : " z"}${hot ? " over" : ""}"${hot ? ` title="${v} in progress — over the WIP limit of ${S.bOpts.wip}"` : ""}>${v || "·"}${hot ? " ⚠" : ""}</div>`;
      }).join("")}
    </div>`;
    if (!open) return h;
    if (r.secs.length === 1) return h + cardRow(r, 0, M, canMove);
    r.secs.forEach((s, si) => {
      if (found && !s.cards.some(x => x.hit)) return;      // searching: only the sections holding matches
      const k = "c:" + id + ":" + s.path, o2 = found || bOpen(k, s.count.doing > 0);
      h += `<div class="br bsec">
        <div class="lab" data-act="b-tog" data-key="${esc(k)}" data-open="${o2 ? 1 : 0}" tabindex="0" role="button" aria-expanded="${o2}" title="${esc(s.path)}">
          <span class="car">${o2 ? "▼" : "▶"}</span><span class="st">${esc(s.title || "(before the first heading)")}</span></div>${
        COLS.map(c => `<div class="num${s.count[c] ? "" : " z"}">${s.count[c] || "·"}</div>`).join("")}
      </div>`;
      if (o2) h += cardRow(r, si, M, canMove);
    });
    return h;
  }

  function cardRow(r, si, M, canMove) {
    const s = r.secs[si];
    return `<div class="br cards"><div></div>${COLS.map(c => {
      const found = !!M.q && r.hits > 0;
      const ks = s.cards.filter(k => k.state === c && (!found || k.hit));
      const inner = c === "done" && !S.bOpts.showDone && !found && ks.length
        ? `<button class="dpill" data-act="b-opt" data-k="showDone" title="Show done cards">✓ ${ks.length} done</button>`
        : ks.map(k => card(k, M, canMove)).join("");
      return `<div class="kcell" data-drop="${esc(r.id)}|${si}|${c}">${inner}</div>`;
    }).join("")}</div>`;
  }

  function card(k, M, canMove) {
    const mv = canMove && k.box, i = COLS.indexOf(k.state), cl = M.claims.get(k) || [];
    const badges = cl.map(x => `<span class="jbadge" style="--jc:${x.job.color}" title="${esc(x.job.tag + " · item " + x.item.n + " of “" + x.job.title + "”" + (x.job.thread ? " — " + x.job.thread : ""))}">${esc(x.job.tag)}·${x.item.n}</span>`).join("");
    const tip = k.full + (k.box ? "" : "\n— a note under ## " + (k.state === "doing" ? "Doing" : "Next") + ", not a checkbox; edit it in tasks.md")
      + (k.orphan ? "\n— in progress, but no active job claims it" : "")
      + (cl.length > 1 ? "\n— claimed by " + cl.length + " jobs at once" : "");
    return `<div class="kc${k.box ? "" : " free"}${k.sub ? " sub" : ""}${cl.length > 1 ? " clash" : ""}${k.orphan ? " orphan" : ""}" data-state="${k.state}"${
      mv ? ` draggable="true" tabindex="0" data-spec="${esc(k.spec)}" data-sec="${k.si}" data-line="${k.line}"` : ""} title="${esc(tip)}">
      <span class="kt">${badges ? `<span class="kb">${badges}</span>` : ""}${inlineCode(k.text)}</span>${
      mv ? `<span class="mv">${i > 0 ? `<button data-act="b-mv" data-d="-1" title="Move left (←)" aria-label="Move left">◀</button>` : ""}${
        i < 2 ? `<button data-act="b-mv" data-d="1" title="Move right (→)" aria-label="Move right">▶</button>` : ""}</span>` : ""}
    </div>`;
  }

  function listView() {
    const q = S.q.trim().toLowerCase();
    const match = n => !q || n.id.includes(q) || (n.title || "").toLowerCase().includes(q)
      || (n.summary || "").toLowerCase().includes(q) || (n.room || "").includes(q);
    const grouped = [];
    const seen = new Set();
    for (const r of roomsList()) {
      const ns = nodes().filter(n => n.room === r.id && match(n));
      ns.forEach(n => seen.add(n.id));
      if (ns.length) grouped.push({ title: r.title || r.id, ns });
    }
    const rest = nodes().filter(n => !seen.has(n.id) && !(roomsList().some(r => r.id === n.room)) && match(n));
    if (rest.length) grouped.push({ title: "ungrouped", ns: rest });
    const total = grouped.reduce((a, g) => a + g.ns.length, 0);
    return `${total ? grouped.map(g => `<div class="rgrp"><div class="rgh">${esc(g.title)}</div>${g.ns.map(n => `
        <div class="nrow" data-act="pick" data-id="${esc(n.id)}">
          <span class="ki">${KIND_ICON[n.kind] || "·"}</span>
          <span class="cd dot" style="background:${ST_COLOR[n.status] || "var(--dim)"};flex:none"></span>
          <span class="nt">${esc(n.title)}</span>
          ${(n.invariants || []).length ? `<span class="tag">🔒${n.invariants.length}</span>` : ""}
          <span class="tag ${specd(n) ? "sp" : ""}">${specd(n) ? "spec" : "stub"}</span>
        </div>`).join("")}</div>`).join("")
      : `<div class="empty-tab">Nothing matches "${esc(S.q)}".</div>`}`;
  }

  function reqTab() {
    const rs = requests();
    return `${rs.length ? rs.slice().reverse().map(r => `
      <div class="req">
        <span class="achip" style="color:${ACT_COLOR[r.action] || "var(--dim)"};border-color:currentColor">${esc(r.action)}</span>
        <div class="rb">
          <div class="rt">${esc((r.node && byId()[r.node] && byId()[r.node].title) || r.node || r.route || "")}</div>
          <div class="rm">${r.note ? esc(r.note) + " · " : ""}${r.route ? esc(r.route) + " · " : ""}${timeAgo(r.ts)}</div>
        </div>
        <span class="del" data-act="req-del" data-id="${esc(r.id)}" title="Remove">✕</span>
      </div>`).join("")
      : `<div class="empty-tab">Nothing queued.<br>Buttons on the <b>This page</b> tab add requests here;<br>Claude sees them at the next <span class="mono">/standup</span>.</div>`}
      <div class="note">
        <textarea id="ta-note" placeholder="Note to Claude — anything you noticed on this page…"></textarea>
        <div class="edbar" style="margin-top:7px"><button class="ebtn primary" data-act="req-note">Queue note</button>
        <span class="edhelp" style="margin:0 0 0 8px">read next session · no AI call now</span></div>
      </div>`;
  }

  function drawer() {
    const rs = requests();
    let body;
    if (S.err && !S.data) {
      body = `<div class="errbox"><b>Scaffold can't reach its data.</b><br><br>
        <code>GET ${BASE}/data</code> failed (${esc(S.err)}).<br><br>
        Is the wiring installed and the gate on? Start the dev server with
        <code>SCAFFOLD_PANEL=1</code>. See <code>.github/skills/scaffolding/SKILL.md</code>,
        or run <code>/install-scaffold</code>.</div>`;
    } else {
      body = S.tab === "all" ? allTab() : S.tab === "req" ? reqTab() : pageTab();
    }
    const n = cur();
    const proj = (tree().project || (tree().framework && tree().framework.project) || "").trim();
    const boardOn = !S.editing && S.tab === "all" && S.view === "board";
    return `<div class="drawer${S.editing || boardOn ? " wide" : ""}${boardOn ? " board" : ""}${STANDALONE ? " solo" : ""}">
      <div class="hd"><span>⌂</span><span class="ttl">${STANDALONE ? "Specs" : "Scaffold"}</span>
        ${STANDALONE
          ? `<span class="route mono" title="every spec in this project">${esc(proj || "")}${proj ? " · " : ""}${nodes().length} nodes</span>`
          : `<span class="route mono" title="${esc(location.pathname)}">${esc(location.pathname)}</span>
             <span class="x" data-act="toggle" title="Close (Esc)">✕</span>`}</div>
      <div class="tabs">
        <div class="tab ${S.tab === "page" ? "on" : ""}" data-act="tab" data-tab="page">${
          STANDALONE ? (n ? esc(n.title) : "Spec") : "This page"}</div>
        <div class="tab ${S.tab === "all" ? "on" : ""}" data-act="tab" data-tab="all">All specs</div>
        <div class="tab ${S.tab === "req" ? "on" : ""}" data-act="tab" data-tab="req">Requests${rs.length ? " · " + rs.length : ""}</div>
      </div>
      <div class="body">${body}</div>
      <div class="ft">🏗 ${STANDALONE ? "specs" : "scaffolding"} · no AI calls · data: FEATURE_TREE.json${editable() ? "" : " · read-only"}</div>
    </div>`;
  }

  function pill() {
    const n = cur();
    const rs = requests().length;
    const dotColor = S.err && !S.data ? "var(--red)" : (n ? (ST_COLOR[n.status] || "var(--dim)") : "var(--dim)");
    return `<button class="pill" data-act="toggle" title="Scaffold — specs for this page (Esc closes)">
      <span class="dot" style="background:${dotColor}"></span>⌂ Scaffold${rs ? `<span class="rbadge">${rs}</span>` : ""}</button>`;
  }

  /* keep the highlighter under the caret in sync — never re-renders the panel,
     so focus, selection and undo history all survive typing */
  function sync() {
    const t = root.querySelector("#md"), h = root.querySelector("#hl");
    if (!t || !h) return;
    h.innerHTML = hiDoc(t.value) + "\n ";
    h.scrollTop = t.scrollTop; h.scrollLeft = t.scrollLeft;
  }

  function render() {
    if (!root) return;
    root.innerHTML = `<div class="wrap">${css()}${S.open ? drawer() : ""}${STANDALONE ? "" : pill()}
      ${S.toast ? `<div class="toast ${S.toastBad ? "bad" : ""}">${esc(S.toast)}</div>` : ""}</div>`;
    if (S.open && S.editing) {
      const ta = root.querySelector("#md");
      if (ta) { ta.value = S.doc; sync(); ta.focus(); }
    }
    if (S.open && S.tab === "all" && S.qFocus) {
      const q = root.querySelector("#q");
      if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
    }
    if (S.focusCard) {                        // a moved card keeps keyboard focus in its new column
      const [sp, ln, si] = S.focusCard.split("|");
      S.focusCard = null;
      const el = root.querySelector('.kc[data-spec="' + CSS.escape(sp) + '"][data-line="' + CSS.escape(ln) + '"]')
        // moved into Done while done cards are hidden: land on that section's "✓ N done" instead
        || (si !== "" && root.querySelector('.kcell[data-drop="' + CSS.escape(sp + "|" + si + "|done") + '"] .dpill'));
      if (el) el.focus();
    }
  }

  /* ---------------- events ---------------- */
  function persist() {
    LS.setItem(LS_OPEN, S.open ? "1" : "0");
    LS.setItem(LS_TAB, S.tab);
    LS.setItem(LS_FS, String(S.fs));
    LS.setItem(LS_VIEW, S.view);
  }

  function copyText(t, msg) {
    const done = () => toast(msg || "Copied — paste it into Claude Code");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(done, () => fallback());
    } else fallback();
    function fallback() {
      const a = document.createElement("textarea");
      a.value = t; a.style.position = "fixed"; a.style.opacity = "0";
      document.body.appendChild(a); a.select();
      try { document.execCommand("copy"); done(); } catch (e) { toast("Copy failed", true); }
      document.body.removeChild(a);
    }
  }

  function leaveEdit(next) {
    if (S.dirty && !confirm("Unsaved spec edits. Discard them?")) return false;
    S.editing = false; S.dirty = false;
    if (next) next();
    return true;
  }

  function onClick(e) {
    const el = e.composedPath().find(x => x && x.dataset && x.dataset.act);
    if (!el) return;
    const act = el.dataset.act;
    S.qFocus = false;
    if (act === "toggle") {
      if (STANDALONE) return;                     // the panel IS the page; nothing to close to
      if (S.editing && !leaveEdit()) return;
      S.open = !S.open; persist(); render();
    }
    else if (act === "tab") {
      if (S.editing && !leaveEdit()) return;
      S.tab = el.dataset.tab; persist(); render();
    }
    else if (act === "pick") {
      if (S.editing && !leaveEdit()) return;
      S.nodeId = el.dataset.id; S.tab = "page"; persist(); render();
    }
    else if (act === "fold") { secState[el.dataset.key] = !secState[el.dataset.key]; render(); }
    else if (act === "edit") {
      const n = cur(); if (!n) return;
      S.doc = docFromNode(n); S.editing = true; S.dirty = false; render();
    }
    else if (act === "cancel") { if (leaveEdit()) render(); }
    else if (act === "save") saveDoc();
    else if (act === "copy") copyText(root.querySelector("#md").value);
    else if (act === "copy-read") { const n = cur(); if (n) copyText(docFromNode(n)); }
    else if (act === "fs") {
      S.fs = +el.dataset.px; persist();
      const ed = root.querySelector("#ed");
      if (ed) ed.style.setProperty("--fs", S.fs + "px");
      root.querySelectorAll('[data-act="fs"]').forEach(b =>
        b.classList.toggle("on", +b.dataset.px === S.fs));
      sync();
    }
    else if (act === "req-cover") queueReq("cover");
    else if (act === "req-verify") queueReq("verify");
    else if (act === "req-spec") queueReq("spec");
    else if (act === "req-note") {
      const ta = root.querySelector("#ta-note");
      const note = ta ? ta.value.trim() : "";
      if (note) queueReq("note", note);
    }
    else if (act === "req-del") removeReq(el.dataset.id);
    else if (act === "b-view") { S.view = el.dataset.v === "list" ? "list" : "board"; persist(); if (S.view === "board") loadBoard(true); render(); }
    else if (act === "b-tog") { S.bOpen[el.dataset.key] = el.dataset.open !== "1"; saveBOpen(); render(); }
    else if (act === "b-opt") { const k = el.dataset.k; S.bOpts[k] = !S.bOpts[k]; saveBOpts(); render(); }
    else if (act === "b-wip") { S.bOpts.wip = Math.max(1, Math.min(99, (+S.bOpts.wip || 3) + (+el.dataset.d))); saveBOpts(); render(); }
    else if (act === "b-all") setAll(el.dataset.v === "1");
    else if (act === "b-reload") loadBoard(true);
    else if (act === "b-go") goSpec(el.dataset.id);
    else if (act === "b-mv") {
      const kc = e.composedPath().find(x => x && x.classList && x.classList.contains("kc"));
      if (kc) nudge(kc, +el.dataset.d);
    }
  }

  /* drag a card between columns of its own section — the only move that's one character */
  function dropCell(e) {
    if (!S.drag) return null;
    const cell = e.composedPath().find(x => x && x.classList && x.classList.contains("kcell"));
    if (!cell) return null;
    const [id, si, st] = cell.dataset.drop.split("|");
    return id === S.drag.spec && si === S.drag.sec && st !== S.drag.state ? cell : null;
  }

  function onInput(e) {
    const el = e.composedPath()[0];
    if (!el || !el.dataset) return;
    if (el.id === "md") {
      S.doc = el.value;
      if (!S.dirty) {                       // first keystroke: surface the unsaved marker
        S.dirty = true;
        const bar = root.querySelector(".edbar .sp");
        if (bar && !root.querySelector(".dirty")) {
          const s = document.createElement("span");
          s.className = "dirty"; s.textContent = "unsaved";
          bar.insertAdjacentElement("afterend", s);
        }
      }
      sync();
      return;
    }
    if (el.dataset.act === "q") { S.q = el.value; S.qFocus = true; render(); }
  }

  /* ---------------- SPA navigation tracking ---------------- */
  function onNav() {
    if (S.editing && S.dirty) return;      // don't yank a spec out from under an edit
    S.nodeId = null; S.editing = false; render();
  }
  ["pushState", "replaceState"].forEach(k => {
    const orig = history[k];
    history[k] = function () { const r = orig.apply(this, arguments); window.dispatchEvent(new Event("a0scaffold:nav")); return r; };
  });
  window.addEventListener("popstate", onNav);
  window.addEventListener("a0scaffold:nav", onNav);

  /* ---------------- boot ---------------- */
  function mount() {
    host = document.createElement("div");
    host.id = "__agent0_scaffold";
    root = host.attachShadow({ mode: "open" });
    (document.body || document.documentElement).appendChild(host);
    root.addEventListener("click", onClick);
    root.addEventListener("input", onInput);
    root.addEventListener("scroll", e => {
      const el = e.composedPath()[0];
      if (el && el.id === "md") sync();
    }, true);
    root.addEventListener("keydown", e => {   // Enter / Space work on every focusable board control
      const el = e.composedPath()[0];
      if ((e.key === "Enter" || e.key === " ") && el && el.dataset && el.dataset.act && el.getAttribute("role")) {
        e.preventDefault(); el.click();
      }
    });
    root.addEventListener("keydown", e => {   // ← → move a focused card: the keyboard twin of a drag
      const el = e.composedPath()[0];
      if (!el || !el.classList || !el.classList.contains("kc") || !el.dataset.line) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); nudge(el, e.key === "ArrowLeft" ? -1 : 1); }
    });
    root.addEventListener("dragstart", e => {
      const el = e.composedPath()[0];
      if (!el || !el.classList || !el.classList.contains("kc") || !el.dataset.line) return;
      S.drag = { spec: el.dataset.spec, sec: el.dataset.sec, line: +el.dataset.line, state: el.dataset.state };
      e.dataTransfer.effectAllowed = "move";
      try { e.dataTransfer.setData("text/plain", el.textContent.trim()); } catch (x) { /* some browsers refuse */ }
      el.classList.add("lift");
    });
    root.addEventListener("dragover", e => {
      const cell = dropCell(e);
      if (!cell) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      root.querySelectorAll(".kcell.over").forEach(x => { if (x !== cell) x.classList.remove("over"); });
      cell.classList.add("over");
    });
    root.addEventListener("drop", e => {
      const cell = dropCell(e);
      if (!cell) return;
      e.preventDefault();
      const d = S.drag;
      S.drag = null;
      moveCard(d.spec, d.line, cell.dataset.drop.split("|")[2]);
    });
    root.addEventListener("dragend", () => {
      S.drag = null;
      root.querySelectorAll(".over, .lift").forEach(x => x.classList.remove("over", "lift"));
    });
    // compute on read: coming back to the tab re-reads the board, so it's never stale
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && S.open && S.tab === "all" && S.view === "board" && S.tasks !== undefined) loadBoard(true);
    });
    window.addEventListener("keydown", e => {
      if (e.key === "Escape" && S.open && !STANDALONE) {
        if (S.editing && !leaveEdit()) return;
        S.open = false; persist(); render();
      } else if (e.key === "Escape" && STANDALONE && S.editing) {
        if (leaveEdit()) render();                // Esc backs out of the editor, not the page
      }
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key === "s" && S.open && S.editing) { e.preventDefault(); saveDoc(); }
    });
    window.addEventListener("beforeunload", e => {
      if (S.editing && S.dirty) { e.preventDefault(); e.returnValue = ""; }
    });
  }

  async function boot() {
    await refresh();
    mount();
    render();
    // internal hook for tests/debugging — not a public API
    window.__AGENT0_SCAFFOLD_API = { S, render, matchNode, cur, refresh, docFromNode, parseDoc, hiDoc, sync,
      parseTasks, parseJob, linkJobItem, boardModel, loadBoard, moveCard, flipBox };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
