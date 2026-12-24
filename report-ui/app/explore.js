/* explore.js: "Explore", every chart a filter (sg-obs report UI v0.9.0).
 *
 * Made on 24 December 2026 by cl-1.observability@dinis at Dinis Cruz's word ("the main UI is missing quite a number of
 * features we had in the other UXs (like the ability to filter by clicking on days and hours) ... the type of user and
 * request"), after PrompTugal's observability explorer ("more like Kibana, with everything linked to everything").
 *
 * It reads the cleaned rows (events/<day>.jsonl) of the data vault linked into this report vault as data/, in this
 * browser only. Those rows were already checked by tools/obs_lib.py: no IP address, cookie, user-agent string or name;
 * the page-load id is used here only to spot automation and is never shown. Every value came from a stranger's note, so
 * everything is drawn with textContent. Click any bar or row to filter by it; click a filter chip to remove it.
 */
(function () {
  'use strict';
  var ENGAGED = 10, MAX_DAYS = 31, SHOW_ROWS = 200;
  var CSS = [
    '.ex-chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 10px}.ex-chip{font:inherit;font-size:.8rem;border:1px solid var(--g1);background:var(--surface);color:var(--ink);border-radius:999px;padding:.1rem .6rem;cursor:pointer}',
    '.ex-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}.ex-card{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:12px 14px}',
    '.ex-card h2{font-size:.78rem;letter-spacing:.06em;text-transform:uppercase;margin:0 0 .5rem}.ex-row{display:flex;align-items:center;gap:8px;font-size:.84rem;cursor:pointer;padding:1px 0}',
    '.ex-row:hover .ex-lab{text-decoration:underline}.ex-lab{flex:0 0 42%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ex-bar{flex:1;height:10px;background:var(--line);border-radius:3px;overflow:hidden;display:flex}',
    '.ex-bar i{display:block;height:100%}.ex-n{flex:0 0 3.5em;text-align:right;font-variant-numeric:tabular-nums}',
    '.ex-cols{display:flex;align-items:flex-end;gap:2px;height:110px;margin-top:4px}.ex-col{flex:1;display:flex;flex-direction:column-reverse;cursor:pointer;min-width:6px;height:100%}',
    '.ex-col i{display:block;width:100%}.ex-col.sel{outline:2px solid var(--ink);outline-offset:1px}.ex-axis{display:flex;gap:2px;font-size:.66rem;color:var(--ink3)}.ex-axis span{flex:1;text-align:center;min-width:6px}',
    '.ex-key{display:flex;flex-wrap:wrap;gap:10px;font-size:.78rem;margin:.2rem 0 .6rem}.ex-key i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px}',
    '.ex-t{border-collapse:collapse;font-size:.8rem;width:100%}.ex-t th,.ex-t td{text-align:left;padding:3px 6px;border-bottom:1px solid var(--line);white-space:nowrap}.ex-t tr.c{cursor:pointer}.ex-t tr.c:hover td{background:var(--line)}',
    '.ex-tw{overflow-x:auto;margin-top:12px}.ex-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:12px}.ex-tile{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:10px 12px}',
    '.ex-tile b{display:block;font-size:1.6rem}.ex-tile span{font-size:.8rem;color:var(--ink2)}'
  ].join('\n');
  var WHO_COLOR = { person: 'var(--g1)', synthetic: '#c47a12', webdriver: '#8a6bd1', headless: '#8a6bd1', googlebot: '#1f9d6b', bingbot: '#1f9d6b', bot: '#7f8c8d', 'reused-id': '#b0413e' };
  var colorOf = function (w) { return WHO_COLOR[w] || '#999'; };
  var F = {}, ROWS = null, DAYS = [], loading = null, LIVE = null, SEEN = {}, LASTMSG = '';
  var KEEP = ['type', 'site', 'host', 'path', 'pv', 'ref', 'screen', 'agent', 'via', 'country', 'vid', 'visible_s', 'scroll', 'name', 'value', 'email', 'account', 'person_name'];
  var receivedAt = function (fid) { var h = String(fid || '').split('_')[0]; return /^\d+$/.test(h) ? new Date(Number(h)).toISOString().slice(0, 16) + 'Z' : ''; };
  function provisional(list) {   // notes drained but not folded yet: only the known fields, as text; marked as not checked
    var added = 0;
    (list || []).forEach(function (x) {
      if (!x || !x.ev || typeof x.ev !== 'object' || SEEN[x.file_id]) return; SEEN[x.file_id] = 1;
      var r = { _prov: true, _at: receivedAt(x.file_id) }; KEEP.forEach(function (k) { var v = x.ev[k]; if (v != null && (typeof v === 'string' || typeof v === 'number')) r[k] = typeof v === 'string' ? v.slice(0, 254) : v; });
      if (typeof r.type !== 'string' || !/^(view|read|event)$/.test(r.type)) return;
      classify([r], {}); ROWS.push(r); added++;
      if (r._day && DAYS.indexOf(r._day) < 0) DAYS.push(r._day);
    });
    return added;
  }
  function classify(rows, pages) {
    rows.forEach(function (r) {
      r._day = String(r._at || '').slice(0, 10); r._hour = String(r._at || '').slice(11, 13);
      r._who = String(r.via || '').indexOf('synthetic') === 0 ? 'synthetic' : r.agent ? String(r.agent) : (r.pv && pages[r.pv] && Object.keys(pages[r.pv]).length > 1) ? 'reused-id' : 'person';
      r._kind = r.type === 'event' ? 'event ' + (r.name || '') : r.type;
      r._src = r.ref === '' || r.ref == null ? 'direct' : r.ref === 'self' ? 'internal' : String(r.ref);
      r._id = r.person_name ? r.person_name + (r.email ? ' <' + r.email + '>' : '') : (r.email || r.account || '');
    });
  }

  function el(tag, attrs) {
    var e = document.createElement(tag), k, i; attrs = attrs || {};
    for (k in attrs) { if (attrs[k] == null || attrs[k] === false) continue; if (k === 'class') e.className = attrs[k]; else if (k === 'text') e.textContent = attrs[k]; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); }
    for (i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c == null || c === false) continue; (Array.isArray(c) ? c : [c]).forEach(function (x) { if (x != null) e.appendChild(x.nodeType ? x : document.createTextNode(String(x))); }); }
    return e;
  }

  // Load the rows once (newest MAX_DAYS days), and class each one as obs_lib.py does: a declared agent, our synthetic
  // walkers (?via=synthetic-...), a page-load id seen on more than one page (reused-id), else a person.
  async function load(ctx) {
    if (ROWS) return ROWS;
    if (loading) return loading;
    loading = (async function () {
      var names = [];
      try { var ls = await ctx.sg.vfs.list('data/events'); names = (ls || []).map(function (x) { return typeof x === 'string' ? x : (x.name || x.path || ''); }); } catch (e) { names = []; }
      names = names.map(function (n) { return String(n).split('/').pop(); }).filter(function (n) { return /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(n); }).sort().slice(-MAX_DAYS);
      var rows = [];
      var texts = await Promise.all(names.map(function (n) { return ctx.sg.vfs.readText('data/events/' + n).catch(function () { return ''; }); }));
      texts.forEach(function (t) { t.split('\n').forEach(function (l) { if (!l) return; try { var r = JSON.parse(l); if (r && typeof r === 'object' && typeof r.type === 'string') rows.push(r); } catch (e) { } }); });
      var pages = {};
      rows.forEach(function (r) { if (r.pv && r.type !== 'event') { (pages[r.pv] = pages[r.pv] || {})[r.path] = 1; } });
      // v0.11.0: who is who, from the linked people vault (people/), joined here by the note's file id; never stored elsewhere
      try {
        var pn = ((await ctx.sg.vfs.list('people/people')) || []).map(function (x) { return String(typeof x === 'string' ? x : (x.name || x.path || '')).split('/').pop(); }).filter(function (n) { return /\.jsonl$/.test(n); });
        var ptexts = await Promise.all(pn.map(function (n) { return ctx.sg.vfs.readText('people/people/' + n).catch(function () { return ''; }); }));
        var byF = {}; ptexts.forEach(function (t) { t.split('\n').forEach(function (l) { try { var x = JSON.parse(l); if (x && x._f) byF[x._f] = x; } catch (e) { } }); });
        rows.forEach(function (r) { var x = byF[r._f]; if (x) { ['email', 'account', 'person_name'].forEach(function (k) { if (typeof x[k] === 'string') r[k] = x[k].slice(0, 254); }); } });
      } catch (e) { }
      classify(rows, pages);
      rows.forEach(function (r) { if (r._f) SEEN[r._f] = 1; });
      DAYS = names.map(function (n) { return n.slice(0, 10); });
      ROWS = rows;
      if (window.MKSDrain && window.MKSDrain.openInbox) { try { provisional(await window.MKSDrain.openInbox()); } catch (e) { } }
      return rows;
    })();
    return loading;
  }

  var DIMS = [['day', 'Day', '_day'], ['hour', 'Hour (UTC)', '_hour'], ['who', 'Visitor', '_who'], ['kind', 'Kind', '_kind'], ['page', 'Page', 'path'],
    ['screen', 'Screen', 'screen'], ['country', 'Country', 'country'], ['source', 'Source', '_src'], ['ident', 'Shared identity', '_id']];
  var fieldOf = {}; DIMS.forEach(function (d) { fieldOf[d[0]] = d[2]; });
  function match(r, skip) { for (var k in F) { if (k === skip) continue; var v = r[fieldOf[k]]; if (String(v == null ? '' : v) !== F[k]) return false; } return true; }
  function toggle(k, v, redraw) { if (F[k] === v) delete F[k]; else F[k] = v; redraw(); }

  function stackRows(rows, field) {   // [[value, {who: n}, total]]
    var m = {};
    rows.forEach(function (r) { var v = String(r[field] == null || r[field] === '' ? '(none)' : r[field]); var o = m[v] = m[v] || {}; o[r._who] = (o[r._who] || 0) + 1; });
    return Object.keys(m).map(function (v) { var t = 0; for (var w in m[v]) t += m[v][w]; return [v, m[v], t]; }).sort(function (a, b) { return b[2] - a[2]; });
  }
  function barList(title, key, rows, field, redraw, limit) {
    var c = el('section', { class: 'ex-card' }, el('h2', { text: title + (F[key] ? ' (filtered)' : '') }));
    var data = stackRows(rows, field).slice(0, limit || 12), mx = data.length ? data[0][2] : 1;
    if (!data.length) c.appendChild(el('p', { class: 'small', text: 'Nothing matches.' }));
    data.forEach(function (d) {
      var bar = el('span', { class: 'ex-bar' });
      Object.keys(d[1]).sort().forEach(function (w) { var i = el('i'); i.style.width = (100 * d[1][w] / mx) + '%'; i.style.background = colorOf(w); i.title = w + ': ' + d[1][w]; bar.appendChild(i); });
      var row = el('div', { class: 'ex-row', role: 'button', tabindex: '0', title: 'Filter by ' + d[0], onclick: function () { toggle(key, d[0] === '(none)' ? '' : d[0], redraw); } },
        el('span', { class: 'ex-lab', text: (F[key] === d[0] ? '● ' : '') + d[0] }), bar, el('span', { class: 'ex-n', text: String(d[2]) }));
      c.appendChild(row);
    });
    return c;
  }
  function columns(title, key, rows, field, labels, redraw) {
    var c = el('section', { class: 'ex-card' }, el('h2', { text: title + ' (click to filter)' }));
    var m = {}; labels.forEach(function (l) { m[l] = {}; });
    rows.forEach(function (r) { var v = r[field]; if (!m[v]) return; m[v][r._who] = (m[v][r._who] || 0) + 1; });
    var mx = 1; labels.forEach(function (l) { var t = 0; for (var w in m[l]) t += m[l][w]; if (t > mx) mx = t; });
    var cols = el('div', { class: 'ex-cols' }), axis = el('div', { class: 'ex-axis' });
    labels.forEach(function (l, i) {
      var t = 0; for (var w in m[l]) t += m[l][w];
      var col = el('div', { class: 'ex-col' + (F[key] === l ? ' sel' : ''), title: l + ': ' + t, role: 'button', onclick: function () { toggle(key, l, redraw); } });
      Object.keys(m[l]).sort().forEach(function (w) { var seg = el('i'); seg.style.height = (100 * m[l][w] / mx) + '%'; seg.style.background = colorOf(w); col.appendChild(seg); });
      cols.appendChild(col); axis.appendChild(el('span', { text: labels.length > 12 ? (i % 3 === 0 ? l.slice(-2) : '') : l.slice(5) }));
    });
    c.appendChild(cols); c.appendChild(axis);
    return c;
  }

  async function render(root, ctx) {
    if (!document.getElementById('ex-css')) document.head.appendChild(el('style', { id: 'ex-css', text: CSS }));
    var box = el('div'); root.appendChild(box);
    if (!ctx.sg || !ctx.sg.vfs || !ctx.sg.vfs.list) { box.appendChild(el('p', { class: 'small', text: 'Explore reads the linked data vault (data/), so it works inside SG/App.' })); return; }
    box.appendChild(el('p', { class: 'small', text: 'Reading the rows from the linked data vault…' }));
    if (ctx.writable && ctx.sg.append && !window.MKSDrain && ctx.loadJs) { try { await ctx.loadJs(ctx.ui + 'app/drain.js'); } catch (e) { } }
    if (ctx.writable && window.MKSDrain && window.MKSDrain.useBridge) window.MKSDrain.useBridge(ctx.sg);
    var rows;
    try { rows = await load(ctx); } catch (e) { box.textContent = 'The rows could not be read: ' + ((e && e.message) || e); return; }
    var redraw = function () { box.textContent = ''; draw(box, ROWS, redraw, ctx); };
    redraw();
  }

  function liveBar(redraw, ctx) {
    var bar = el('div', { class: 'ex-chips' });
    if (!(ctx.writable && window.MKSDrain && window.MKSDrain.drainNow)) { bar.appendChild(el('span', { class: 'small', text: 'Live view: open this vault with its vault key to drain from here.' })); return bar; }
    var st = el('span', { class: 'small', role: 'status', text: LASTMSG });
    var tick = async function () {
      st.textContent = LASTMSG = 'Draining…';
      try { var r = await window.MKSDrain.drainNow(); var n = provisional(r.seen); st.textContent = LASTMSG = 'Last drain ' + new Date().toISOString().slice(11, 19) + ' UTC: ' + (r.records || 0) + ' new note(s)' + (n ? ', shown now' : '') + '.'; if (n) redraw(); }
      catch (e) { st.textContent = LASTMSG = 'Drain stopped: ' + ((e && e.message) || e); }
    };
    var btn = el('button', { class: 'ex-chip', type: 'button', text: LIVE ? '■ Stop live' : '▶ Live: drain every 30 s', onclick: function () {
      if (LIVE) { clearInterval(LIVE); LIVE = null; redraw(); return; }
      LIVE = setInterval(tick, 30000); tick(); redraw();
    } });
    bar.appendChild(btn); bar.appendChild(el('button', { class: 'ex-chip', type: 'button', text: 'Drain once', onclick: tick })); bar.appendChild(st);
    bar.appendChild(el('span', { class: 'small', text: ' Notes drained here show at once (marked "not folded yet") and are checked and counted by the next scheduled drain.' }));
    return bar;
  }
  function draw(box, rows, redraw, ctx) {
    box.appendChild(liveBar(redraw, ctx || {}));
    var sel = rows.filter(function (r) { return match(r); });
    var chips = el('div', { class: 'ex-chips' }, el('span', { class: 'small', text: Object.keys(F).length ? 'Filters (click to remove):' : 'No filter: click any bar, column or row to filter by it.' }));
    DIMS.forEach(function (d) { if (F[d[0]] != null) chips.appendChild(el('button', { class: 'ex-chip', type: 'button', onclick: function () { delete F[d[0]]; redraw(); }, text: d[1] + ': ' + (F[d[0]] || '(none)') + '  ✕' })); });
    if (Object.keys(F).length) chips.appendChild(el('button', { class: 'ex-chip', type: 'button', onclick: function () { F = {}; redraw(); }, text: 'Clear all' }));
    box.appendChild(chips);
    var views = sel.filter(function (r) { return r.type === 'view'; }), reads = sel.filter(function (r) { return r.type === 'read'; });
    var people = views.filter(function (r) { return r._who === 'person'; }).length;
    var tiles = el('div', { class: 'ex-tiles' });
    [[sel.length, 'rows matching'], [views.length, 'page views'], [people, 'of them by people'], [reads.length, 'reads'], [reads.filter(function (r) { return (r.visible_s || 0) >= ENGAGED; }).length, 'reads of 10 s or more'], [sel.filter(function (r) { return r.type === 'event'; }).length, 'steps (events)']]
      .forEach(function (t) { tiles.appendChild(el('div', { class: 'ex-tile' }, el('b', { text: String(t[0]) }), el('span', { text: t[1] }))); });
    box.appendChild(tiles);
    var key = el('div', { class: 'ex-key' }); Object.keys(stackRows(sel, '_who').reduce(function (o, d) { o[d[0]] = 1; return o; }, {})).forEach(function (w) { var i = el('i'); i.style.background = colorOf(w); key.appendChild(el('span', null, i, w)); });
    box.appendChild(key);
    var hours = []; for (var h = 0; h < 24; h++) hours.push((h < 10 ? '0' : '') + h);
    var g1 = el('div', { class: 'ex-grid' });
    g1.appendChild(columns('Rows per day', 'day', rows.filter(function (r) { return match(r, 'day'); }), '_day', DAYS, redraw));
    g1.appendChild(columns('Rows per hour of the day, UTC', 'hour', rows.filter(function (r) { return match(r, 'hour'); }), '_hour', hours, redraw));
    box.appendChild(g1);
    var g2 = el('div', { class: 'ex-grid' }); g2.style.marginTop = '12px';
    [['who', 'Visitor (person or automated, by class)', '_who'], ['kind', 'Kind of note (view, read, step)', '_kind'], ['page', 'Page', 'path'], ['source', 'Source', '_src'], ['screen', 'Screen', 'screen'], ['country', 'Country (from the time zone)', 'country']].concat(rows.some(function (r) { return r._id; }) ? [['ident', 'Shared identity (by the person\'s choice)', '_id']] : [])
      .forEach(function (d) { g2.appendChild(barList(d[1], d[0], rows.filter(function (r) { return match(r, d[0]); }), d[2], redraw, d[0] === 'page' ? 15 : 12)); });
    box.appendChild(g2);
    var t = el('table', { class: 'ex-t' }), hd = el('tr');
    ['Time (UTC)', 'Visitor', 'Shared identity', 'Kind', 'Page', 'Source', 'Screen', 'Country', 'Seconds visible', 'Scrolled', ''].forEach(function (x) { hd.appendChild(el('th', { text: x })); }); t.appendChild(hd);
    sel.slice().sort(function (a, b) { return String(b._at).localeCompare(String(a._at)); }).slice(0, SHOW_ROWS).forEach(function (r) {
      var tr = el('tr', { class: 'c', title: 'Filter by this page', onclick: function () { toggle('page', r.path, redraw); } });
      [String(r._at || '').replace('T', ' ').replace('Z', ''), r._who, r._id, r._kind, r.path, r._src, r.screen, r.country || '', r.visible_s != null ? r.visible_s : '', r.scroll != null ? Math.round(100 * r.scroll) + '%' : '', r._prov ? 'not folded yet' : '']
        .forEach(function (v) { tr.appendChild(el('td', { text: String(v) })); });
      t.appendChild(tr);
    });
    box.appendChild(el('div', { class: 'ex-tw' }, el('h2', { class: 'small', text: 'The rows, newest first (' + Math.min(SHOW_ROWS, sel.length) + ' of ' + sel.length + '; click a row to filter by its page)' }), t));
    box.appendChild(el('p', { class: 'small', text: 'Read in this browser from the data vault\'s cleaned rows (events/<day>.jsonl, the newest ' + MAX_DAYS + ' days): no IP address, cookie, user-agent string or name is in them. Times are to the minute the lane received the note. Visitor classes: person; a class the browser declared (webdriver, headless, googlebot, bot ...); synthetic (our walkers, ?via=synthetic-...); reused-id (one page-load id on more than one page).' }));
  }

  window.OBSExplore = { render: render, reset: function () { F = {}; if (LIVE) { clearInterval(LIVE); LIVE = null; } } };
})();
