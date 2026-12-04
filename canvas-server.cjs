#!/usr/bin/env node
/*
 * Agent0 Feature Canvas — portable, auth-gated server.
 *
 * A self-contained way to put the feature canvas ONLINE for any project, behind a password,
 * without touching the app itself. Zero dependencies (Node built-ins only), so it runs on any
 * Node host — Railway, Render, Fly, a VPS — or locally. It serves only what's on an allowlist:
 * the canvas, the specs page, FEATURE_TREE.json, and — read-only, when the repo is present —
 * each spec's tasks.md and the job files in .github/jobs/. It never exposes app source or secrets.
 *
 * Think of it as a plugin: drop these three files together (canvas-server.cjs + canvas.html +
 * the project's FEATURE_TREE.json), set a password, and deploy — the app stays untouched.
 *
 * Two pages:
 *   /        the canvas  — the map
 *   /specs   the specs   — the same editor the in-app Scaffold uses, served as its own page
 *
 * /specs exists so projects with NO HTML surface to inject into — a PyQt or Tk desktop app,
 * a CLI, an API-only service — still get the spec editor. Put it on a second monitor next to
 * the app: same simultaneity, one window over instead of one drawer over. It serves
 * scaffold.js unchanged; only the host differs. Web apps still want the in-app Scaffold,
 * because that one knows which route you're on.
 *
 * Environment:
 *   CANVAS_PASSWORD  REQUIRED. The server refuses to start without it.
 *   CANVAS_USER      Basic-auth username. Default: "admin".
 *   PORT             Listen port. Default: 8080. (Railway / Render / Fly set this for you.)
 *   CANVAS_ROOT      Directory holding canvas.html + FEATURE_TREE.json. Default: process.cwd().
 *   CANVAS_EDIT      Set to "1" to allow WRITES from /specs (editing invariants and flair,
 *                    moving cards on the board, and queueing requests). DEFAULT OFF — a deployed canvas stays read-only, so
 *                    putting this online never makes your specs editable by whoever has the
 *                    password. Turn it on for local use only.
 *   CANVAS_REPO      Repo root holding .github/specs/ and .github/jobs/ — the board reads
 *                    tasks and jobs from here, and edits write here.
 *                    Default: CANVAS_ROOT. Set it when the tree lives in a subfolder
 *                    (e.g. CANVAS_ROOT=./canvas but the specs are one level up).
 *
 * Run:   CANVAS_PASSWORD=secret node canvas-server.cjs
 * Edit:  CANVAS_PASSWORD=secret CANVAS_EDIT=1 node canvas-server.cjs
 * Then open the URL and log in with CANVAS_USER / CANVAS_PASSWORD.
 *
 * See docs/feature-canvas.md → "Put it online (auth-gated)" for deploy recipes.
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const USER = process.env.CANVAS_USER || 'admin';
const PASS = process.env.CANVAS_PASSWORD;
const PORT = parseInt(process.env.PORT, 10) || 8080;
const ROOT = path.resolve(process.env.CANVAS_ROOT || process.cwd());

if (!PASS) {
  console.error('[canvas] Refusing to start: CANVAS_PASSWORD is not set.');
  console.error('[canvas] Set a password, e.g.  CANVAS_PASSWORD=your-secret node canvas-server.cjs');
  process.exit(1);
}

const EDIT = process.env.CANVAS_EDIT === '1';
const REPO = path.resolve(process.env.CANVAS_REPO || ROOT);
const SCAF = path.join(REPO, '.github', 'scaffolding');

// The ONLY paths this server will ever serve. Everything else 404s — the app is never exposed.
const ALLOW = {
  '/': 'canvas.html',
  '/canvas.html': 'canvas.html',
  '/FEATURE_TREE.json': 'FEATURE_TREE.json',
  '/scaffold.js': 'scaffold.js',
};
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};

// The /specs shell: nothing but a host for scaffold.js, which does all the work.
const SPECS_SHELL = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Specs</title>
<style>html,body{margin:0;height:100%;background:#0d1117}</style></head><body>
<script>window.__AGENT0_SCAFFOLD_STANDALONE=1;</script>
<script src="/scaffold.js" defer></script></body></html>`;

// Spec and job ids: letters, digits, '-' and '_' only. No '/', '\' or '.', so an id can
// never climb out of the directory it names.
const okId = s => /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(String(s || ''));
const readJSON = (p, fb) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fb; } };

/* Bounded write: replace only the body between `## {name}` and the next `## `.
   Everything else in the file is left byte-for-byte alone. */
function writeSection(file, name, items, title) {
  // A /cover-ed node has verification.md but often no requirements.md or design.md.
  // Creating one is correct — but give it a real heading, not the bare filename.
  const kind = path.basename(file, '.md');
  const fresh = '# ' + kind.charAt(0).toUpperCase() + kind.slice(1) + ': ' + (title || kind) + '\n';
  let t = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : fresh;
  const body = items.map(i => '- ' + i).join('\n') + '\n';
  const re = new RegExp('(^## ' + name + '\\s*\\n)([\\s\\S]*?)(?=^## |\\s*$(?![\\s\\S]))', 'm');
  if (re.test(t)) t = t.replace(re, (_, h) => h + '\n' + body + '\n');
  else t = t.replace(/\s*$/, '') + '\n\n## ' + name + '\n\n' + body;
  fs.writeFileSync(file, t);
}

function queueAdd(entry) {
  fs.mkdirSync(SCAF, { recursive: true });
  const f = path.join(SCAF, 'requests.json');
  const q = readJSON(f, []);
  q.push(Object.assign({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    ts: new Date().toISOString(),
  }, entry));
  fs.writeFileSync(f, JSON.stringify(q, null, 2));
  return q;
}

function scaffoldRoute(req, res, urlPath, send) {
  if (urlPath === '/__scaffold/data') {
    return send(200, JSON.stringify({
      tree: readJSON(path.join(ROOT, 'FEATURE_TREE.json'), {}),
      routes: readJSON(path.join(SCAF, 'routes.json'), {}),
      requests: readJSON(path.join(SCAF, 'requests.json'), []),
      editable: EDIT,
    }));
  }
  // The board reads every spec's tasks.md RAW. scaffold.js owns the grammar, exactly as it
  // does for invariants, so the server never interprets Markdown. One level only —
  // .github/specs/<id>/tasks.md — never recursive, so worktrees and copies can't leak in.
  if (urlPath === '/__scaffold/tasks' && req.method === 'GET') {
    const dir = path.join(REPO, '.github', 'specs');
    let names;
    try { names = fs.readdirSync(dir); }
    catch { return send(404, JSON.stringify({ error: 'no .github/specs here — the board falls back to FEATURE_TREE.json' })); }
    const files = {};
    for (const name of names) {
      if (name.startsWith('_') || !okId(name)) continue;
      try {
        const f = path.join(dir, name, 'tasks.md'), st = fs.statSync(f);
        if (st.isFile() && st.size <= 2097152) files[name] = fs.readFileSync(f, 'utf8');   // 2 MB: far past any real task list
      } catch { /* no tasks.md */ }
    }
    return send(200, JSON.stringify({ files }));
  }
  // Jobs: one file per job in .github/jobs/, each written only by the thread that owns it.
  // Read-only here — the board shows jobs, it never edits them. A missing folder just
  // means nobody has started a job yet.
  if (urlPath === '/__scaffold/jobs' && req.method === 'GET') {
    const dir = path.join(REPO, '.github', 'jobs');
    let names;
    try { names = fs.readdirSync(dir); } catch { return send(200, '{"jobs":{}}'); }
    const jobs = {};
    for (const name of names) {
      const m = /^([A-Za-z0-9][A-Za-z0-9_-]{0,99})\.md$/.exec(name);
      if (!m || m[1].toLowerCase() === 'readme') continue;
      try {
        const f = path.join(dir, name), st = fs.statSync(f);
        if (st.isFile() && st.size <= 262144) jobs[m[1]] = { md: fs.readFileSync(f, 'utf8'), mtime: st.mtimeMs };
      } catch { /* unreadable: skip */ }
    }
    return send(200, JSON.stringify({ jobs }));
  }
  if (req.method !== 'POST') return send(404, '{"error":"not found"}');
  if (!EDIT) return send(403, '{"error":"read-only — start with CANVAS_EDIT=1 to enable editing"}');
  let raw = '';
  req.on('data', c => { raw += c; if (raw.length > 65536) req.destroy(); });
  req.on('end', () => {
    let b; try { b = JSON.parse(raw); } catch { return send(400, '{"error":"bad json"}'); }
    try {
      if (urlPath === '/__scaffold/save') {
        if (!okId(b.node)) return send(400, '{"error":"bad node"}');
        const secs = {};
        if (Array.isArray(b.invariants)) secs.invariants = b.invariants;
        if (Array.isArray(b.flair)) secs.flair = b.flair;
        if (!Object.keys(secs).length && Array.isArray(b.items)
            && ['invariants', 'flair'].includes(b.section)) secs[b.section] = b.items;
        if (!Object.keys(secs).length) return send(400, '{"error":"nothing to save"}');
        const dir = path.join(REPO, '.github', 'specs', b.node);
        if (fs.existsSync(dir)) {
          if (secs.invariants) writeSection(path.join(dir, 'requirements.md'), 'Constraints', secs.invariants, b.node);
          if (secs.flair) writeSection(path.join(dir, 'design.md'), 'Flair', secs.flair, b.node);
          queueAdd({ action: 'spec-edited', node: b.node, route: '',
                     note: Object.keys(secs).join(' + ') + ' edited via /specs' });
          return send(200, '{"ok":true,"mode":"saved"}');
        }
        queueAdd({ action: 'note', node: b.node, route: '',
                   note: Object.keys(secs).map(k => '[' + k + '] ' + secs[k].join(' | ')).join('  ') });
        return send(200, '{"ok":true,"mode":"queued"}');
      }
      if (urlPath === '/__scaffold/task') {
        // Move one card: flip the single character between a checkbox's brackets.
        // The client names the line AND sends its exact current text; if the file has
        // moved on since the board read it, nothing is written (409) and the board
        // re-reads. The file is handled as bytes, so exactly ONE byte changes — CRLF
        // endings, em-dashes and every other byte stay as they were.
        if (!okId(b.node)) return send(400, '{"error":"bad node"}');
        const to = String(b.to);
        if (to !== ' ' && to !== '~' && to !== 'x') return send(400, JSON.stringify({ error: 'to must be " ", "~" or "x"' }));
        const line = Number(b.line);
        if (!Number.isInteger(line) || line < 1) return send(400, '{"error":"bad line"}');
        const f = path.join(REPO, '.github', 'specs', b.node, 'tasks.md');
        let buf;
        try { buf = fs.readFileSync(f); } catch { return send(404, '{"error":"no tasks.md for that spec"}'); }
        const raw = buf.toString('latin1');            // one char per byte: indices are byte offsets
        let start = 0;
        for (let k = 1; k < line; k++) {
          const j = raw.indexOf('\n', start);
          if (j < 0) return send(409, '{"error":"that line no longer exists"}');
          start = j + 1;
        }
        let end = raw.indexOf('\n', start);
        if (end < 0) end = raw.length;
        let bytes = raw.slice(start, end);
        if (bytes.endsWith('\r')) bytes = bytes.slice(0, -1);
        const text = Buffer.from(bytes, 'latin1').toString('utf8');
        if (text !== String(b.expect)) return send(409, JSON.stringify({ error: 'line changed since the board read it', current: text }));
        const m = /^(\s*(?:[-*+]|\d+[.)])\s+\[)[ xX~]\]/.exec(bytes);
        if (!m) return send(409, '{"error":"that line is not a checkbox"}');
        buf[start + m[1].length] = to.charCodeAt(0);
        fs.writeFileSync(f, buf);
        return send(200, '{"ok":true}');
      }
      if (urlPath === '/__scaffold/request') {
        let q;
        if (b.remove) {
          q = readJSON(path.join(SCAF, 'requests.json'), []).filter(r => r.id !== b.remove);
          fs.mkdirSync(SCAF, { recursive: true });
          fs.writeFileSync(path.join(SCAF, 'requests.json'), JSON.stringify(q, null, 2));
        } else {
          if (b.node != null && b.node !== '' && !okId(b.node)) return send(400, '{"error":"bad node"}');
          q = queueAdd({ action: String(b.action || 'note'), node: b.node || null,
                         route: String(b.route || ''), note: String(b.note || '').slice(0, 2000) });
        }
        return send(200, JSON.stringify({ ok: true, requests: q }));
      }
    } catch (e) {
      return send(500, JSON.stringify({ error: String((e && e.message) || e).slice(0, 200) }));
    }
    send(404, '{"error":"not found"}');
  });
}

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function isAuthed(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Basic ')) return false;
  let decoded;
  try { decoded = Buffer.from(h.slice(6), 'base64').toString('utf8'); } catch { return false; }
  const i = decoded.indexOf(':');
  if (i < 0) return false;
  const u = decoded.slice(0, i);
  const p = decoded.slice(i + 1);
  // evaluate both halves regardless, to avoid short-circuit timing differences
  const okUser = safeEqual(u, USER);
  const okPass = safeEqual(p, PASS);
  return okUser && okPass;
}

const server = http.createServer((req, res) => {
  if (!isAuthed(req)) {
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Feature Canvas", charset="UTF-8"' });
    res.end('Authentication required.');
    return;
  }
  const urlPath = (req.url || '/').split('?')[0];

  const send = (code, body, type) => {
    res.writeHead(code, {
      'Content-Type': type || 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
    });
    res.end(body);
  };

  if (urlPath === '/specs') return send(200, SPECS_SHELL, TYPES['.html']);
  if (urlPath.startsWith('/__scaffold/')) return scaffoldRoute(req, res, urlPath, send);

  const rel = ALLOW[urlPath];
  if (!rel) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found.');
    return;
  }
  fs.readFile(path.join(ROOT, rel), (err, data) => {
    if (err) {
      const msg = rel === 'FEATURE_TREE.json'
        ? '{"error":"FEATURE_TREE.json not found in CANVAS_ROOT — run /feature-tree to generate it"}'
        : 'Not found.';
      res.writeHead(404, { 'Content-Type': rel.endsWith('.json') ? 'application/json' : 'text/plain' });
      res.end(msg);
      return;
    }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(rel)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
    });
    res.end(data);
  });
});

const HOST = process.env.HOST || '0.0.0.0'; // bind all interfaces — required by Railway/Render/Fly/containers
server.listen(PORT, HOST, () => {
  console.log(`[canvas] serving ${ROOT} on ${HOST}:${PORT} — basic auth on (user "${USER}").`);
  console.log('[canvas]   /        the canvas (map)');
  console.log('[canvas]   /specs   the spec editor' + (EDIT ? '  — WRITES ENABLED' : '  — read-only'));
  if (EDIT) console.log(`[canvas] editing writes only to ${path.join(REPO, '.github')} — specs + request queue.`);
  else console.log('[canvas] set CANVAS_EDIT=1 to allow editing (keep it off for anything deployed).');
  console.log('[canvas] app source and secrets are never exposed.');
});
