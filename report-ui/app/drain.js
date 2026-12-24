/* drain.js: "Drain now" from inside the report app, in parallel, in this browser.
 *
 * Ported on 17 December 2026 by cl-8.omkneehealth.observability@dinis, at Dinis Cruz's word ("Build in-app drain"),
 * from PrompTugal's observability explorer (PrompTugal/PrompTugal__Agent__Observability, history/assets/obs/obs-view.js,
 * observability@PrompTugal.dinis, 5 and 6 November 2026): the same eight steps, six fetches in flight, every record
 * of a batch opened at once, and the records written STILL SEALED to the data vault's inbox/, which tools/obs_drain.py
 * (v1.5) opens, checks and folds into the rows at its next run. The browser never writes rows or reports itself.
 *
 * Keys: the keeper's own creds file (the JSON tools/obs_drain.py reads: host, data_vault_key, enum_key), chosen from
 * this device and kept in this page's memory only: never stored, sent anywhere but SG/Send, or shown. The SG/Vault
 * library (v0.2.3, twelve files) is loaded from newsroom.sgit.ai, pinned by SHA-256 (subresource integrity).
 */
(function () {
  'use strict';
  var LIB = 'https://newsroom.sgit.ai/assets/vendor/sg-vault/v0.2.3/';
  var FILES = [
    ['sg-send/sg-send-crypto.js', 'sha256-LErxa7r09D5+sPgpipzYM4Qp+Zx77CDF1/TalsiOOc4='],
    ['sg-send/sg-send.js', 'sha256-m8mOWA9fwa2/ji0nMYHmr6O9mjgT6oob8k3dB+G4tB4='],
    ['sg-vault/sg-vault-crypto.js', 'sha256-+NMTWSBKnjM9J0ROoqN8G7EbvHkNDPTPqV/p+SgtbmY='],
    ['sg-vault/sg-vault-object-store.js', 'sha256-pF160Pnb2RZ3eFwxKKgyLUIJyzWrXYFVUdy/Hs7tnJ4='],
    ['sg-vault/sg-vault-ref-manager.js', 'sha256-W46oes6D1Z6JVFEdmTK9OWgCDFcHA3UZTHQnoIP7cp8='],
    ['sg-vault/sg-vault-commit.js', 'sha256-5obeN1bq7tGFcIprqWGUQpr7MGfxRRCOdYDYdlmN2c4='],
    ['sg-vault/sg-vault.js', 'sha256-AQiIT5uNU55MlFcZAybWStxaksgIgD8NqxS553KzrSY='],
    ['sg-vault/sg-vault--file-ops.js', 'sha256-8RTbiXVGOLXkreHcP11HU6xnKkMjwoboyO0EEnYOaGE='],
    ['sg-vault/sg-vault--folder-ops.js', 'sha256-EP6hN3QixTaK6tBAUAwoE1+vy5GEJ5AadEg+I+GzbX8='],
    ['sg-vault/sg-vault--sync.js', 'sha256-ufUh57cMpm9tEZc3gzf5VN7qTtNGhTXsMGQUnHzx/MY='],
    ['sg-vault/sg-vault--history.js', 'sha256-JlshXichatJej6fIO0fIMHt5kKCj+4glTuIUnSg13S0='],
    ['sg-vault/sg-vault--branches.js', 'sha256-vB7si7wjJqc+wYCe1YjSbz/nURvyS1LkdEDD2QUm89E=']
  ];
  var STEPS = ['Load the vault library (pinned, from newsroom.sgit.ai)', 'Open the data vault with its vault key', 'List the lanes (enum key)',
    'Read the drain key from identity/private/', 'Fetch and open the records (six in flight)', 'Write them, still sealed, to inbox/ and push', 'Mark them processed'];
  var STEPS_B = ['The host does the calls (no library)', 'Reach the linked data vault (data/)', 'List its lanes (the host derives the key)',
    'Read the drain key across the link', 'Fetch and open the records (six in flight)', 'Write them, still sealed, to this vault\'s inbox/ and push', 'Mark them processed'];
  var CSS = [
    '.dr-btn{font:600 .85rem system-ui;padding:.35rem .9rem;border-radius:8px;border:0;background:var(--g1);color:#fff;cursor:pointer}.dr-btn:disabled{opacity:.6;cursor:default}',
    '.dr-box{background:var(--surface);border:2px solid var(--g1);border-radius:12px;padding:14px 16px;margin:0 0 12px}',
    '.dr-box h2{margin-bottom:.4rem}.dr-row{display:flex;flex-wrap:wrap;gap:.6rem;align-items:center;margin:.3rem 0}',
    '.dr-steps{margin:.6rem 0;padding-left:1.4rem;font-size:.86rem}.dr-steps li{color:var(--ink3)}.dr-steps li.run{color:var(--ink);font-weight:600}.dr-steps li.done,.dr-steps li.skip{color:var(--ink2)}.dr-steps li.err{color:var(--g2);font-weight:600}',
    '.dr-steps small{margin-left:.4rem;color:var(--ink3);font-weight:400}.dr-steps em{margin-left:.4rem;font-style:normal;color:var(--ink3);font-size:.78rem}',
    '.dr-steps li.done::marker{content:"✓  "}.dr-steps li.skip::marker{content:"–  "}.dr-steps li.err::marker{content:"✗  "}',
    '.dr-prog{height:6px;background:var(--line);border-radius:3px;overflow:hidden}.dr-prog i{display:block;height:100%;width:0;background:var(--g1);transition:width .2s}',
    '.dr-box input[type=file]{font-size:.8rem}',
    '.dr-det{margin:.6rem 0}.dr-det summary{cursor:pointer;font-weight:600;font-size:.88rem}.dr-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin:.5rem 0}',
    '.dr-tw h3{font-size:.8rem;margin:.4rem 0 .2rem;text-transform:uppercase;letter-spacing:.04em}.dr-tw{overflow-x:auto}.dr-t{border-collapse:collapse;font-size:.8rem;width:100%}.dr-t th,.dr-t td{text-align:left;padding:2px 6px;border-bottom:1px solid var(--line)}'
  ].join('\n');
  var KEYS = null, libP = null, running = false;
  var enc = new TextEncoder(), dec = new TextDecoder();

  function el(tag, attrs) {
    var e = document.createElement(tag), k, i; attrs = attrs || {};
    for (k in attrs) { if (attrs[k] == null || attrs[k] === false) continue; if (k === 'class') e.className = attrs[k]; else if (k === 'text') e.textContent = attrs[k]; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); }
    for (i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c == null || c === false) continue; (Array.isArray(c) ? c : [c]).forEach(function (x) { if (x != null) e.appendChild(x.nodeType ? x : document.createTextNode(String(x))); }); }
    return e;
  }
  var unb64 = function (s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); };

  function loadLib() {
    return libP || (libP = (async function () {
      for (var f of FILES) {
                await new Promise(function (ok, no) {
          var s = document.createElement('script'); s.src = LIB + f[0]; s.integrity = f[1]; s.crossOrigin = 'anonymous';
          s.onload = ok; s.onerror = function () { no(new Error('could not load ' + f[0] + ' (blocked, or not the pinned file)')); }; document.head.appendChild(s);
        });
      }
      if (typeof SGVault === 'undefined' || typeof SGSend === 'undefined') throw new Error('the vault library loaded but did not start');   // top-level classes: global bindings, not window properties
    })().catch(function (e) { libP = null; throw e; }));
  }

  // The whole drain. ui: { step(i, state, detail), progress(n, of) }.
  async function drain(ui) {
    var t0 = performance.now(), times = {};
    ui.step(0, 'run'); await loadLib(); ui.step(0, 'done');
    var ep = String(KEYS.host).replace(/\/+$/, ''), vk = String(KEYS.data_vault_key), vid = vk.split(':').pop(), enumKey = String(KEYS.enum_key);
    ui.step(1, 'run', vid);
    var sgSend = new SGSend({ endpoint: ep, token: KEYS.access_token || '' });
    var vault = await SGVault.open(sgSend, (typeof SGVaultCrypto !== 'undefined' && SGVaultCrypto.stripKeyPrefix) ? SGVaultCrypto.stripKeyPrefix(vk) : vk, { cloneBranch: 'obs-browser' });
    if (!vault.writable) throw new Error('the data vault opened read-only: this is not its vault key');
    // Writes to SG/Send need an access token: the keeper's (from the keys file or typed), else one stored in the vault.
    var tokenFrom = 'your';
    if (!sgSend.token) { var t = await vault.readEmbeddedAccessToken(); if (t) { sgSend.token = t; tokenFrom = 'the vault\'s'; } }
    if (!sgSend.token) throw new Error('SG/Send needs an access token to write: add it below (kept in memory only), or as access_token in the keys file');
    ui.step(1, 'done', 'writable, with ' + tokenFrom + ' access token');
    var api = async function (op, body) {
      var r = await fetch(ep + '/api/vault/append/' + op + '/' + vid, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-sgraph-vault-enum-key': enumKey }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(op + ': HTTP ' + r.status); return r.json();
    };
    ui.step(2, 'run');
    var entries = [], after = null;
    for (;;) { var r = await api('list', Object.assign({ include_content: false, limit: 200 }, after ? { after_file_id: after } : {})); entries.push.apply(entries, r.entries || []); if (!r.truncated || !(r.entries || []).length) break; after = r.entries[r.entries.length - 1].file_id; }
    var byLane = {}; entries.forEach(function (e) { (byLane[e.inbox] = byLane[e.inbox] || []).push(e.file_id); });
    ui.step(2, 'done', entries.length + ' waiting on ' + Object.keys(byLane).length + ' lane(s)');
    if (!entries.length) { for (var i = 3; i < STEPS.length; i++) ui.step(i, 'skip', 'nothing to do'); return { records: 0, opened: 0, kinds: {} }; }
    ui.step(3, 'run');
    if (vault.needsLoading('/identity')) await vault.loadSubTreeOnDemand('/identity');
    if (vault.needsLoading('/identity/private')) await vault.loadSubTreeOnDemand('/identity/private');
    var pem = dec.decode(await vault.getFile('/identity/private', 'private_key.pem'));
    var key = await crypto.subtle.importKey('pkcs8', unb64(pem.replace(/-----[^-]+-----/g, '').replace(/\s/g, '')), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt']);
    pem = null;
    ui.step(3, 'done', 'RSA-OAEP, imported non-extractable');
    ui.step(4, 'run', '0 of ' + entries.length);
    var batches = []; Object.keys(byLane).forEach(function (t) { var ids = byLane[t]; for (var i = 0; i < ids.length; i += 50) batches.push([t, ids.slice(i, i + 50)]); });
    var lines = [], kinds = {}, opened = 0, next = 0;
    var openOne = async function (f) {
      try {
        var env = JSON.parse(atob(atob(f.content)));
        var aes = await crypto.subtle.importKey('raw', await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, key, unb64(env.w)), 'AES-GCM', false, ['decrypt']);
        return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.i) }, aes, unb64(env.c))));
      } catch (e) { return null; }
    };
    var worker = async function () {
      while (next < batches.length) {
        var b = batches[next++], res = await api('fetch', { inbox: b[0], file_ids: b[1] }), files = res.files || [];
        var evs = await Promise.all(files.map(openOne));
        files.forEach(function (f, i) {
          lines.push(JSON.stringify({ file_id: f.file_id, content: f.content }));
          if (evs[i]) { opened++; var k = evs[i].type === 'event' ? 'event ' + (evs[i].name || '') : String(evs[i].type || '?'); kinds[k] = (kinds[k] || 0) + 1; }
        });
        ui.step(4, 'run', lines.length + ' of ' + entries.length); ui.progress(lines.length, entries.length);
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, batches.length) }, worker));
    ui.step(4, 'done', opened + ' opened of ' + lines.length);
    ui.step(5, 'run');
    var name = 'browser-' + new Date().toISOString().replace(/[:.]/g, '-') + '.jsonl';
    if (vault.needsLoading('/inbox')) await vault.loadSubTreeOnDemand('/inbox');
    if (!vault.listFolder('/inbox')) await vault.createFolder('/inbox');
    var meta = { meta: { by: 'report app', records: lines.length, secs: Math.round((performance.now() - t0) / 100) / 10 } };
    await vault.addFile('/inbox', name, enc.encode([JSON.stringify(meta)].concat(lines).join('\n') + '\n'));
    await vault.pushIfMatch();
    ui.step(5, 'done', 'inbox/' + name);
    ui.step(6, 'run');
    var marks = []; Object.keys(byLane).forEach(function (t) { var ids = byLane[t]; for (var i = 0; i < ids.length; i += 100) marks.push([t, ids.slice(i, i + 100)]); });
    var nm = 0, marker = async function () { while (nm < marks.length) { var m = marks[nm++]; await api('mark-processed', { inbox: m[0], file_ids: m[1] }); } };
    await Promise.all(Array.from({ length: Math.min(6, marks.length) }, marker));
    ui.step(6, 'done', entries.length + ' marked');
    return { records: entries.length, opened: opened, kinds: kinds, file: name };
  }

  // v0.8.0: the drain through the host's bridge (Dinis, 24 Dec 2026: "fix the in-app drain"). Vault apps get no network of
  // their own (connect-src blob: data:), so every call goes through window.sg: the data vault is linked into the report vault
  // as data/ (a declared *.link.json with its read key in .vault/owner/ro-links.json); sg.append.* with path 'data' lists,
  // fetches and marks its lanes (the host derives the lanes' enum key from that read key); the drain key is read across
  // the link; the records are written STILL SEALED to this report vault's own inbox/ and pushed (sg.vfs.write, sg.sync.push).
  // tools/obs_drain.py folds that inbox/ at its next run. No key is chosen, typed or held by this page.
  var BRIDGE = null, LINK = 'data';
  async function drainBridge(ui) {
    var sg = BRIDGE, t0 = performance.now(), times = {};
    ui.step(0, 'skip', 'nothing to load');
    ui.step(1, 'run'); await sg.vfs.list(LINK); ui.step(1, 'done', 'the linked data vault (' + LINK + '/), read-only, through the host');
    ui.step(2, 'run');
    var entries = [], after = null;
    for (;;) { var r = await sg.append.list(Object.assign({ path: LINK, include_content: false, limit: 200 }, after ? { after_file_id: after } : {})); entries.push.apply(entries, (r && r.entries) || []); if (!r || !r.truncated || !(r.entries || []).length) break; after = r.entries[r.entries.length - 1].file_id; }
    var byLane = {}; entries.forEach(function (e) { (byLane[e.inbox] = byLane[e.inbox] || []).push(e.file_id); });
    ui.step(2, 'done', entries.length + ' waiting on ' + Object.keys(byLane).length + ' lane(s)');
    if (!entries.length) { for (var i = 3; i < STEPS.length; i++) ui.step(i, 'skip', 'nothing to do'); return { records: 0, opened: 0, kinds: {} }; }
    ui.step(3, 'run');
    var pem = await sg.vfs.readText(LINK + '/identity/private/private_key.pem');
    var key = await crypto.subtle.importKey('pkcs8', unb64(pem.replace(/-----[^-]+-----/g, '').replace(/\s/g, '')), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt']);
    pem = null;
    ui.step(3, 'done', 'RSA-OAEP, imported non-extractable');
    ui.step(4, 'run', '0 of ' + entries.length);
    var batches = []; Object.keys(byLane).forEach(function (t) { var ids = byLane[t]; for (var i = 0; i < ids.length; i += 50) batches.push([t, ids.slice(i, i + 50)]); });
    var lines = [], kinds = {}, opened = 0, next = 0, seen = [];
    var openOne = async function (f) {
      try {
        var env = JSON.parse(atob(atob(f.content)));
        var aes = await crypto.subtle.importKey('raw', await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, key, unb64(env.w)), 'AES-GCM', false, ['decrypt']);
        return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.i) }, aes, unb64(env.c))));
      } catch (e) { return null; }
    };
    var worker = async function () {
      while (next < batches.length) {
        var b = batches[next++], res = await sg.append.fetch({ path: LINK, inbox: b[0], file_ids: b[1] }), files = (res && res.files) || [];
        var evs = await Promise.all(files.map(openOne));
        files.forEach(function (f, i) {
          lines.push(JSON.stringify({ file_id: f.file_id, content: f.content }));
          if (evs[i]) { seen.push({ lane: b[0], file_id: f.file_id, ev: evs[i] }); } else { seen.push({ lane: b[0], file_id: f.file_id, bad: true }); }
          if (evs[i]) { opened++; var k = evs[i].type === 'event' ? 'event ' + (evs[i].name || '') : String(evs[i].type || '?'); kinds[k] = (kinds[k] || 0) + 1; }
        });
        ui.step(4, 'run', lines.length + ' of ' + entries.length); ui.progress(lines.length, entries.length);
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, batches.length) }, worker));
    ui.step(4, 'done', opened + ' opened of ' + lines.length);
    ui.step(5, 'run');
    var name = 'browser-' + new Date().toISOString().replace(/[:.]/g, '-') + '.jsonl';
    var meta = { meta: { by: 'report app (bridge)', records: lines.length, secs: Math.round((performance.now() - t0) / 100) / 10 } };
    var tw = performance.now();
    await sg.vfs.write('inbox/' + name, [JSON.stringify(meta)].concat(lines).join('\n') + '\n');
    var tp = performance.now(); await sg.sync.push(); var te = performance.now();
    ui.step(5, 'done', 'inbox/' + name + ': written in ' + Math.round(tp - tw) + ' ms, pushed by the host in ' + Math.round(te - tp) + ' ms');
    ui.step(6, 'run');
    var marks = []; Object.keys(byLane).forEach(function (t) { var ids = byLane[t]; for (var i = 0; i < ids.length; i += 100) marks.push([t, ids.slice(i, i + 100)]); });
    var nm = 0, marker = async function () { while (nm < marks.length) { var m = marks[nm++]; await sg.append.markProcessed({ path: LINK, inbox: m[0], file_ids: m[1] }); } };
    await Promise.all(Array.from({ length: Math.min(6, marks.length) }, marker));   // v0.8.1: in parallel, six in flight
    ui.step(6, 'done', entries.length + ' marked');
    return { records: entries.length, opened: opened, kinds: kinds, file: name, seen: seen, timings: times };
  }

  // v0.8.1: what was drained, in this page only (Dinis, 24 Dec 2026: "show more details of what was drained"). Built with
  // textContent only: every value came from a stranger's note.
  function details(seen) {
    var wrap = el('details', { class: 'dr-det' }); wrap.appendChild(el('summary', { text: 'What was drained (' + seen.length + ' record(s), shown here only, never saved)' }));
    var cnt = function (f) { var m = {}; seen.forEach(function (x) { var k = x.bad ? '(not opened)' : f(x.ev); if (k != null) m[k] = (m[k] || 0) + 1; }); return Object.keys(m).sort(function (a, b) { return m[b] - m[a]; }).map(function (k) { return [k, m[k]]; }); };
    var table = function (title, head, rows) { var t = el('table', { class: 'dr-t' }), tr = el('tr'); head.forEach(function (h) { tr.appendChild(el('th', { text: h })); }); t.appendChild(tr);
      rows.forEach(function (r) { var row = el('tr'); r.forEach(function (c) { row.appendChild(el('td', { text: String(c == null ? '' : c) })); }); t.appendChild(row); }); return el('div', { class: 'dr-tw' }, el('h3', { text: title }), t); };
    var who = function (e) { return e.agent ? 'automated: ' + e.agent : (String(e.via || '').indexOf('synthetic') === 0 ? 'automated: synthetic' : 'person'); };
    var grid = el('div', { class: 'dr-grid' });
    grid.appendChild(table('By kind', ['Kind', 'Records'], cnt(function (e) { return e.type === 'event' ? 'event ' + (e.name || '') : e.type; })));
    grid.appendChild(table('By visitor', ['Visitor', 'Records'], cnt(who)));
    grid.appendChild(table('By page', ['Page', 'Records'], cnt(function (e) { return e.path; }).slice(0, 15)));
    grid.appendChild(table('By lane', ['Lane', 'Records'], (function () { var m = {}; seen.forEach(function (x) { var k = 'lane ' + String(x.lane).slice(0, 8); m[k] = (m[k] || 0) + 1; }); return Object.keys(m).sort().map(function (k) { return [k, m[k]]; }); })()));
    wrap.appendChild(grid);
    wrap.appendChild(table('Every record', ['#', 'Kind', 'Page', 'Visitor', 'Screen', 'Country', 'Seconds visible', 'Source'], seen.map(function (x, i) {
      var e = x.ev || {}; return x.bad ? [i + 1, '(not opened)', '', '', '', '', '', ''] : [i + 1, e.type === 'event' ? 'event ' + (e.name || '') : e.type, e.path, who(e), e.screen, e.country || '', e.visible_s != null ? e.visible_s : '', e.ref === '' ? 'direct' : e.ref === 'self' ? 'internal' : (e.ref || '')];
    })));
    return wrap;
  }

  // The panel the dashboard shows above its pages.
  function panel(onDone) {
    if (!document.getElementById('dr-css')) document.head.appendChild(el('style', { id: 'dr-css', text: CSS }));
    var box = el('section', { class: 'dr-box', 'aria-label': 'Drain the lanes' });
    var keyNote = el('span', { class: 'small' }), status = el('span', { class: 'small', role: 'status' }), bar = el('i'), list = el('ol', { class: 'dr-steps' }), out = el('div');
    var file = el('input', { type: 'file', accept: '.json,application/json', 'aria-label': 'The keeper creds file' });
    var run = el('button', { class: 'dr-btn', type: 'button', text: 'Drain now', disabled: (KEYS || BRIDGE) ? null : '' });
    var forget = el('button', { class: 'chip', type: 'button', text: 'Forget the keys' });
    var tok = el('input', { type: 'password', autocomplete: 'off', placeholder: 'SG/Send access token, if the keys file has none', 'aria-label': 'SG/Send access token', style: 'min-width:280px;font:inherit;font-size:.8rem;padding:.2rem .5rem' });
    tok.addEventListener('change', function () { if (KEYS) { KEYS.access_token = tok.value.trim(); } tok.value = ''; tok.placeholder = KEYS && KEYS.access_token ? 'access token held in memory' : 'SG/Send access token, if the keys file has none'; });
    function showKeys() {
      if (BRIDGE) { keyNote.textContent = 'Through this vault: the linked data vault (data/) and the host\'s lanes. No key to choose.'; run.disabled = running; forget.hidden = true; file.hidden = true; tok.hidden = true; return; }
      keyNote.textContent = KEYS ? 'Keeper keys held in this page\'s memory for data vault ' + String(KEYS.data_vault_key).split(':').pop() + '.' : 'Choose the keeper creds file (the JSON tools/obs_drain.py reads). It stays in this page\'s memory, never saved or shown.';
      run.disabled = !KEYS || running; forget.hidden = !KEYS; file.hidden = !!KEYS; tok.hidden = !KEYS;
    }
    file.addEventListener('change', async function () {
      try {
        var j = JSON.parse(await file.files[0].text()); file.value = '';
        if (j && !j.data_vault_key) { var k = Object.keys(j)[0]; if (k && j[k] && j[k].data_vault_key) j = j[k]; }
        if (!j || !j.data_vault_key || !j.enum_key || !j.host) throw new Error('this file has no host, data_vault_key and enum_key');
        KEYS = { host: j.host, data_vault_key: j.data_vault_key, enum_key: j.enum_key, access_token: j.access_token || '' }; status.textContent = '';
      } catch (e) { status.textContent = 'Not a keeper creds file: ' + e.message; }
      showKeys();
    });
    forget.addEventListener('click', function () { KEYS = null; tok.placeholder = 'SG/Send access token, if the keys file has none'; showKeys(); });
    run.addEventListener('click', function () {
      if (running || !(KEYS || BRIDGE)) return;
      running = true; showKeys(); out.textContent = ''; bar.style.width = '0';
      list.textContent = ''; (BRIDGE ? STEPS_B : STEPS).forEach(function (t) { list.appendChild(el('li', null, t, el('small'), el('em'))); });
      var started = performance.now(), stepT = [], done = 0;
      var timer = setInterval(function () { status.textContent = ((performance.now() - started) / 1000).toFixed(1) + ' s'; }, 100);
      var ui = {
        step: function (i, st, detail) {
          var li = list.children[i]; if (!li) return; var was = li.className; li.className = st; li.querySelector('small').textContent = detail || '';
          if (st === 'run' && was !== 'run') stepT[i] = performance.now();
          if ((st === 'done' || st === 'skip') && was !== st) { done++; if (stepT[i]) li.querySelector('em').textContent = Math.round(performance.now() - stepT[i]) + ' ms'; bar.style.width = (100 * done / STEPS.length) + '%'; }
        },
        progress: function () {}
      };
      (BRIDGE ? drainBridge(ui) : drain(ui)).then(function (r) {
        bar.style.width = '100%'; status.textContent = 'Done in ' + ((performance.now() - started) / 1000).toFixed(1) + ' s: ' + r.records + ' record(s).';
        if (r.records) out.appendChild(el('p', { class: 'small', text: 'Opened ' + r.opened + ': ' + Object.keys(r.kinds).sort().map(function (k) { return k + ' ' + r.kinds[k]; }).join(', ') + '. They wait, still sealed, in an inbox/ until the next drain run (tools/obs_drain.py) checks them and adds them to this report.' }));
        else out.appendChild(el('p', { class: 'small', text: 'Nothing was waiting in the lanes.' }));
        if (r.seen && r.seen.length) out.appendChild(details(r.seen));
        if (onDone) onDone(r);
      }).catch(function (e) {
        status.textContent = 'Stopped: ' + ((e && e.message) || e); var cur = list.querySelector('.run'); if (cur) cur.className = 'err';
      }).finally(function () { clearInterval(timer); running = false; run.textContent = 'Drain again'; showKeys(); });
    });
    box.appendChild(el('h2', { text: 'Drain the lanes from this browser' }));
    box.appendChild(el('div', { class: 'dr-row' }, file, forget, keyNote));
    box.appendChild(el('div', { class: 'dr-row' }, tok));
    box.appendChild(el('div', { class: 'dr-row' }, run, status));
    box.appendChild(el('div', { class: 'dr-prog' }, bar));
    box.appendChild(list); box.appendChild(out);
    box.appendChild(el('p', { class: 'small', text: 'Seven steps, six fetches in flight. Records go to an inbox/ still sealed; the drain script checks them and folds them in, so this button can never change the counts by itself.' }));
    showKeys();
    return box;
  }
  // v0.7.0: keys kept in the report vault itself (keeper/obs-keeper.json), read by the dashboard only when the vault is
  // opened writable; they stay in this page's memory like a chosen file.
  function setKeys(j) {
    if (KEYS || !j || !j.data_vault_key || !j.enum_key || !j.host) return false;
    KEYS = { host: j.host, data_vault_key: j.data_vault_key, enum_key: j.enum_key, access_token: j.access_token || '' }; return true;
  }
  // v0.10.0: for Explore's near real-time view. drainNow runs the bridge drain without the panel; openInbox opens the
  // records already drained but not yet folded by tools/obs_drain.py (this report vault's inbox/), in this page only.
  var quietUI = { step: function () {}, progress: function () {} };
  async function drainNow() { if (!BRIDGE || running) return { records: 0, seen: [] }; running = true; try { return await drainBridge(quietUI); } finally { running = false; } }
  async function openInbox() {
    if (!BRIDGE) return [];
    var sg = BRIDGE, names = [];
    try { names = ((await sg.vfs.list('inbox')) || []).map(function (x) { return String(typeof x === 'string' ? x : (x.name || x.path || '')).split('/').pop(); }).filter(function (n) { return /\.jsonl$/.test(n); }); } catch (e) { return []; }
    if (!names.length) return [];
    var pem = await sg.vfs.readText(LINK + '/identity/private/private_key.pem');
    var key = await crypto.subtle.importKey('pkcs8', unb64(pem.replace(/-----[^-]+-----/g, '').replace(/\s/g, '')), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt']); pem = null;
    var out = [];
    for (var n of names) {
      var text = ''; try { text = await sg.vfs.readText('inbox/' + n); } catch (e) { continue; }
      var recs = text.split('\n').map(function (l) { try { return JSON.parse(l); } catch (e) { return null; } }).filter(function (r) { return r && typeof r.file_id === 'string' && typeof r.content === 'string'; });
      var evs = await Promise.all(recs.map(async function (f) {
        try {
          var env = JSON.parse(atob(atob(f.content)));
          var aes = await crypto.subtle.importKey('raw', await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, key, unb64(env.w)), 'AES-GCM', false, ['decrypt']);
          return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.i) }, aes, unb64(env.c))));
        } catch (e) { return null; }
      }));
      recs.forEach(function (f, i) { if (evs[i]) out.push({ file_id: f.file_id, ev: evs[i] }); });
    }
    return out;
  }
  function useBridge(sg) { if (sg && sg.append && sg.vfs && sg.sync) { BRIDGE = sg; return true; } return false; }
  window.MKSDrain = { panel: panel, steps: STEPS, setKeys: setKeys, useBridge: useBridge, drainNow: drainNow, openInbox: openInbox };
})();
