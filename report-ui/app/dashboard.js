/* dashboard.js: the shared sg-obs report app (v0.7.0: any site; title, lead and fork from the report vault's report.json).
 * Generalised on 24 December 2026 by cl-1.observability@dinis from the My Knee Score UI vault (below) for send.sgit.ai.
 *
 * Ported on 17 December 2026 by cl-8.omkneehealth.observability@dinis, at Dinis Cruz's word ("Port PHP dashboard"),
 * from the PHP October 2026 newsroom's vault apps (stats-app.js in its public stats vault, and its telemetry
 * dashboard, by dev@php.newsroom): the same look, palette, map and drawing helpers, over this vault's files.
 *
 * It reads only this vault, through window.sg (or fetch when opened as plain files):
 *   latest.json          the list of days
 *   days/<day>.json      one day, made by tools/obs_drain.py: totals, pages, sources, visitors, countries, screens,
 *                        hours (UTC), events. Counts only: no row, visitor code or time finer than the hour.
 *   app/world.json       country outlines, Natural Earth (public domain), Equal Earth projection
 * Every chart is a filter where the data allows it: click a day to keep only that day (click more to add, again to
 * drop), and pick the main site, the fork or both for pages. Everything is drawn as text and SVG; vault strings are
 * set as text, never as HTML.
 */
(function () {
  'use strict';
  var VERSION = '0.10.0';
  var FORK = null;   // v0.7.0: a path prefix for a fork, from the report vault's report.json ("fork"); none by default
  var CFG = { title: 'Readers', lead: '' };
  var CSS = [
    ':root{color-scheme:light;--bg:#f6f5f2;--surface:#fcfcfb;--line:#e4e2dc;--line2:#d2d0c8;--ink:#0b0b0b;--ink2:#52514e;--ink3:#7a7974;--g1:#2a78d6;--g2:#eb6834;--g3:#8f8d86;--g4:#c9c7bf;--hover:#e9eef8;--map0:#ecebe6}',
    '@media (prefers-color-scheme:dark){:root{color-scheme:dark;--bg:#121211;--surface:#1a1a19;--line:#2c2c2a;--line2:#3a3a37;--ink:#f0efec;--ink2:#c3c2b7;--ink3:#8f8e86;--g1:#3987e5;--g2:#d95926;--g3:#7d7c75;--g4:#4a4945;--hover:#232a36;--map0:#262624}}',
    '*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}',
    '.pa{max-width:1180px;margin:0 auto;padding:16px 16px 48px}',
    '.pa h1{font:700 1.6rem/1.2 Georgia,"Times New Roman",serif;margin:0 0 .2rem}.pa h2{font-size:.76rem;letter-spacing:.07em;text-transform:uppercase;color:var(--ink2);margin:0 0 .6rem}',
    '.small{font-size:.8rem;color:var(--ink3)}.lead{color:var(--ink2);max-width:78ch;margin:.2rem 0 .8rem}',
    '.nav{display:flex;flex-wrap:wrap;align-items:center;gap:.25rem;border-bottom:1px solid var(--line2);margin:.6rem 0 .9rem}',
    '.nav button{font:inherit;font-size:.9rem;background:none;border:0;border-bottom:2px solid transparent;padding:.4rem .7rem;color:var(--ink2);cursor:pointer}.nav button.on{color:var(--ink);border-bottom-color:var(--g1);font-weight:600}',
    '.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:12px}',
    '.tile{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:12px 14px}.tile b{display:block;font:700 1.8rem/1.1 Georgia,serif}.tile span{font-size:.8rem;color:var(--ink2)}',
    '.grid{display:grid;grid-template-columns:repeat(12,1fr);gap:12px}.card{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:14px 16px;min-width:0}',
    '.c12{grid-column:span 12}.c6{grid-column:span 6}.c4{grid-column:span 4}@media (max-width:860px){.c6,.c4{grid-column:span 12}}',
    '.legend{display:flex;flex-wrap:wrap;gap:.4rem 1rem;font-size:.82rem;color:var(--ink2);margin:.2rem 0 .5rem}.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:.35rem;vertical-align:-1px}',
    '.bar{display:flex;flex-wrap:wrap;gap:.4rem;align-items:center;margin:.2rem 0 .8rem}.chip{font:inherit;font-size:.8rem;border:1px solid var(--line2);background:var(--surface);color:var(--ink);border-radius:999px;padding:.15rem .65rem;cursor:pointer}.chip.on{background:var(--ink);color:var(--surface);border-color:var(--ink)}',
    '.rows{display:flex;flex-direction:column;gap:3px}.row{display:grid;grid-template-columns:minmax(0,1fr) 3.4rem;gap:8px;align-items:center;padding:2px 4px}',
    '.row .lab{position:relative;min-width:0;font-size:.86rem;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.row .fill{position:absolute;left:0;top:0;bottom:0;background:var(--g1);opacity:.18;border-radius:0 4px 4px 0}',
    '.row .lab span{position:relative}.row .n{text-align:right;font-variant-numeric:tabular-nums;font-size:.86rem;color:var(--ink2)}',
    '.scroll{overflow-x:auto}svg text{fill:var(--ink2);font-size:11px}svg .hit{cursor:pointer}svg .hit:hover,svg .hit:focus{stroke:var(--ink2);stroke-width:1;outline:none}',
    '.tip{position:fixed;pointer-events:none;background:var(--ink);color:var(--surface);font-size:.78rem;padding:4px 8px;border-radius:6px;display:none;z-index:9;max-width:260px}',
    'table{width:100%;border-collapse:collapse;font-size:.84rem}th{text-align:left;font-weight:600;color:var(--ink2);font-size:.72rem;text-transform:uppercase;letter-spacing:.05em;border-bottom:1px solid var(--line2);padding:4px 6px}',
    'td{border-bottom:1px solid var(--line);padding:4px 6px}td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}',
    '.map path{stroke:var(--surface);stroke-width:.5}.map path.has:hover{stroke:var(--ink);stroke-width:1}',
    '.ramp{display:flex;align-items:center;gap:.4rem;font-size:.78rem;color:var(--ink2)}.ramp i{display:inline-block;width:22px;height:10px}',
    '.drlink{font-size:.85rem;font-weight:600;color:var(--g1);text-decoration:none;padding:.35rem .6rem;border:1px solid var(--g1);border-radius:8px}.drlink:hover,.drlink:focus{background:var(--hover)}',
    '.empty{color:var(--ink3);font-size:.86rem}footer{margin-top:20px;font-size:.78rem;color:var(--ink3);max-width:86ch}'
  ].join('\n');
  var PAGES = [['overview', 'Overview'], ['explore', 'Explore'], ['journeys', 'Journeys'], ['pages', 'Pages'], ['audience', 'Audience'], ['events', 'Events'], ['days', 'Days'], ['method', 'How it is made']];
  var S = { page: 'overview', pick: {}, site: 'both', who: 'people', latest: null, days: [], world: null };
  var tip;

  function el(tag, attrs) {
    var e = document.createElement(tag), k, i; attrs = attrs || {};
    for (k in attrs) { if (attrs[k] == null || attrs[k] === false) continue; if (k === 'class') e.className = attrs[k]; else if (k === 'text') e.textContent = attrs[k]; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); }
    for (i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c == null || c === false) continue; (Array.isArray(c) ? c : [c]).forEach(function (x) { if (x != null) e.appendChild(x.nodeType ? x : document.createTextNode(String(x))); }); }
    return e;
  }
  function svg(tag, attrs, text) { var e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; }
  function showTip(e, t) { tip.textContent = t; tip.style.display = 'block'; tip.style.left = Math.min(e.clientX + 12, innerWidth - 270) + 'px'; tip.style.top = (e.clientY + 12) + 'px'; }
  function hideTip() { tip.style.display = 'none'; }
  function card(cls, title) { return el('section', { class: 'card ' + cls }, el('h2', { text: title })); }
  function fmt(n) { return Number(n || 0).toLocaleString('en-GB'); }
  var REGION = (function () { try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { return null; } })();
  function country(code) { if (!code || code === 'unknown') return '(not known)'; try { return (REGION && REGION.of(code)) || code; } catch (e) { return code; } }
  function add(into, from) { for (var k in (from || {})) if (typeof from[k] === 'number') into[k] = (into[k] || 0) + from[k]; return into; }
  function sorted(o) { return Object.keys(o).map(function (k) { return [k, o[k]]; }).filter(function (x) { return x[1] > 0; }).sort(function (a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); }); }
  function sumBots(t) { var n = 0; for (var k in (t.bots || {})) n += t.bots[k]; return n; }
  function isFork(p) { return !!FORK && p.indexOf(FORK) === 0; }
  function siteOk(p) { return S.site === 'both' || (S.site === 'fork') === isFork(p); }

  function selected() { var any = Object.keys(S.pick).length; return S.days.filter(function (d) { return !any || S.pick[d.day]; }); }
  function combine(days) {
    var A = { totals: {}, bots: {}, sources: {}, other: {}, visitors: {}, countries: {}, screens: {}, hours: {}, events: {}, values: {}, pages: {},
      j: { visits: 0, noid: 0, per: {}, entries: {}, exits: {}, steps: {}, paths: {} }, ja: { visits: 0, noid: 0, per: {}, entries: {}, exits: {}, steps: {}, paths: {} }, cover: {}, hosts: {} };
    days.forEach(function (d) {
      add(A.totals, d.totals); add(A.bots, (d.totals || {}).bots); add(A.sources, d.sources); add(A.other, (d.sources || {}).other_sites);
      add(A.visitors, d.visitors); add(A.countries, d.countries); add(A.screens, d.screens); add(A.hours, d.hours_utc);
      add(A.events, (d.events || {}).by_name); add(A.values, (d.events || {}).by_value);
      var addJ = function (T, J) {
        if (!J) return;
        T.visits += J.visits || 0; T.noid += J.views_without_id || 0; add(T.per, J.pages_per_visit); add(T.entries, J.entries); add(T.exits, J.exits);
        (J.steps || []).forEach(function (x) { var k = x.step + '\u0001' + x.from + '\u0001' + x.to; T.steps[k] = (T.steps[k] || 0) + x.visits; });
        (J.paths || []).forEach(function (x) { T.paths[x.path] = (T.paths[x.path] || 0) + x.visits; });
      };
      for (var hk in (d.hosts || {})) { var H = A.hosts[hk] || (A.hosts[hk] = {}); add(H, d.hosts[hk]); }
      addJ(A.j, d.journeys); addJ(A.ja, (d.automated || {}).journeys);
      var P = (d.automated || {}).pages || {};
      for (var cls in P) add(A.cover[cls] || (A.cover[cls] = {}), P[cls]);
      (d.pages || []).forEach(function (p) {
        var q = A.pages[p.path] || (A.pages[p.path] = { path: p.path, views: 0, reads: 0, reads_10s: 0, medians: [] });
        q.views += p.views || 0; q.reads += p.reads || 0; q.reads_10s += p.reads_10s || 0;
        if (p.median_visible_s != null) q.medians.push(p.median_visible_s);
      });
    });
    return A;
  }

  function bars(list, total, label) {
    var box = el('div', { class: 'rows' }), max = list.length ? list[0][1] : 1;
    if (!list.length) return el('p', { class: 'empty', text: 'Nothing in the days picked.' });
    list.forEach(function (x) {
      var f = el('div', { class: 'fill' }); f.style.width = (100 * x[1] / (max || 1)).toFixed(1) + '%';
      var name = label ? label(x[0]) : x[0];
      var r = el('div', { class: 'row' }, el('div', { class: 'lab', title: name }, f, el('span', { text: name })), el('div', { class: 'n', text: fmt(x[1]) }));
      r.addEventListener('mousemove', function (e) { showTip(e, name + ': ' + fmt(x[1]) + (total ? ' (' + Math.round(100 * x[1] / total) + '%)' : '')); }); r.addEventListener('mouseleave', hideTip);
      box.appendChild(r);
    });
    return box;
  }
  function table(head, rows) {
    var t = el('table'), th = el('thead'), tr = el('tr');
    head.forEach(function (h, i) { tr.appendChild(el('th', { class: i ? 'num' : null, text: h })); });
    th.appendChild(tr); t.appendChild(th);
    var tb = el('tbody'); rows.forEach(function (r) { var row = el('tr'); r.forEach(function (c, i) { row.appendChild(el('td', { class: i ? 'num' : null, text: typeof c === 'number' ? fmt(c) : String(c) })); }); tb.appendChild(row); });
    t.appendChild(tb); return el('div', { class: 'scroll' }, t);
  }

  // Page views per day, readers and automated stacked; every bar toggles that day in the filter.
  function dayChart(width) {
    var D = S.days.slice(-30), HH = 190, pl = 34, pr = 8, pt = 10, pb = 26, W = Math.max(320, width);
    var top = 1; D.forEach(function (d) { top = Math.max(top, (d.totals.views || 0) + sumBots(d.totals)); });
    var y = function (v) { return pt + (HH - pt - pb) * (1 - v / top); };
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + HH, width: '100%', role: 'img', 'aria-label': 'Page views per day; click a day to filter' });
    [0, Math.round(top / 2), top].forEach(function (v) { s.appendChild(svg('line', { x1: pl, x2: W - pr, y1: y(v), y2: y(v), stroke: 'var(--line)' })); s.appendChild(svg('text', { x: pl - 6, y: y(v) + 4, 'text-anchor': 'end' }, fmt(v))); });
    var bw = (W - pl - pr) / Math.max(1, D.length), any = Object.keys(S.pick).length;
    D.forEach(function (d, k) {
      var x = pl + k * bw, v = d.totals.views || 0, b = sumBots(d.totals), on = !any || S.pick[d.day];
      var g = svg('g', { opacity: on ? 1 : 0.35 });
      g.appendChild(svg('rect', { x: x + bw * 0.12, width: bw * 0.76, y: y(v), height: y(0) - y(v), fill: 'var(--g1)' }));
      g.appendChild(svg('rect', { x: x + bw * 0.12, width: bw * 0.76, y: y(v + b), height: y(v) - y(v + b), fill: 'var(--g4)' }));
      if (D.length <= 16 || k % Math.ceil(D.length / 12) === 0) g.appendChild(svg('text', { x: x + bw / 2, y: HH - 8, 'text-anchor': 'middle' }, d.day.slice(5)));
      var hit = svg('rect', { class: 'hit', x: x, width: bw, y: pt, height: HH - pt - pb, fill: 'transparent', tabindex: 0, role: 'button', 'aria-pressed': String(!!S.pick[d.day]), 'aria-label': d.day + ': ' + v + ' views, ' + b + ' automated' });
      var toggle = function () { if (S.pick[d.day]) delete S.pick[d.day]; else S.pick[d.day] = true; draw(); };
      hit.addEventListener('click', toggle); hit.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
      hit.addEventListener('mousemove', function (e) { showTip(e, d.day + ': ' + fmt(v) + ' page views, ' + fmt(d.totals.reads) + ' reads, ' + fmt(b) + ' automated'); }); hit.addEventListener('mouseleave', hideTip);
      g.appendChild(hit); s.appendChild(g);
    });
    return el('div', null, el('div', { class: 'legend' }, el('span', null, (function () { var i = el('i'); i.style.background = 'var(--g1)'; return i; })(), 'Page views'), el('span', null, (function () { var i = el('i'); i.style.background = 'var(--g4)'; return i; })(), 'Automated (declared bots, kept apart)')), s);
  }
  function hourChart(A, width) {
    var HH = 150, pl = 34, pr = 8, pt = 10, pb = 22, W = Math.max(320, width), top = 1, h;
    for (h = 0; h < 24; h++) top = Math.max(top, A.hours[(h < 10 ? '0' : '') + h] || 0);
    var y = function (v) { return pt + (HH - pt - pb) * (1 - v / top); }, bw = (W - pl - pr) / 24;
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + HH, width: '100%', role: 'img', 'aria-label': 'Page views by hour of the day, UTC' });
    [0, top].forEach(function (v) { s.appendChild(svg('line', { x1: pl, x2: W - pr, y1: y(v), y2: y(v), stroke: 'var(--line)' })); s.appendChild(svg('text', { x: pl - 6, y: y(v) + 4, 'text-anchor': 'end' }, fmt(v))); });
    for (h = 0; h < 24; h++) (function (h) {
      var key = (h < 10 ? '0' : '') + h, v = A.hours[key] || 0, x = pl + h * bw;
      var r = svg('rect', { x: x + bw * 0.15, width: bw * 0.7, y: y(v), height: y(0) - y(v), fill: 'var(--g1)' });
      r.addEventListener('mousemove', function (e) { showTip(e, key + ':00 UTC: ' + fmt(v) + ' page views'); }); r.addEventListener('mouseleave', hideTip);
      s.appendChild(r); if (h % 3 === 0) s.appendChild(svg('text', { x: x + bw / 2, y: HH - 6, 'text-anchor': 'middle' }, key));
    })(h);
    return s;
  }
  function worldMap(A) {
    var W = S.world, max = 1, code;
    for (code in A.countries) if (code !== 'unknown') max = Math.max(max, A.countries[code]);
    var steps = [0.18, 0.34, 0.52, 0.72, 0.92];
    var step = function (v) { return steps[Math.min(4, Math.floor(4.999 * Math.log(v) / Math.log(max + 1e-9)))] || steps[0]; };
    var s = svg('svg', { viewBox: '0 0 ' + W.width + ' ' + W.height, class: 'map', role: 'img', 'aria-label': 'Page views by country' });
    Object.keys(W.countries).forEach(function (code) {
      var c = W.countries[code], v = A.countries[code];
      var p = svg('path', { d: c.d, fill: v ? 'var(--g1)' : 'var(--map0)', 'fill-opacity': v ? step(v) : 1, class: v ? 'has' : '' });
      p.addEventListener('mousemove', function (e) { showTip(e, (c.name || code) + ': ' + (v ? fmt(v) + ' page views' : 'none in the days picked')); });
      p.addEventListener('mouseleave', hideTip); s.appendChild(p);
    });
    var ramp = el('div', { class: 'ramp' }, 'fewer');
    steps.forEach(function (o) { var i = el('i'); i.style.background = 'var(--g1)'; i.style.opacity = o; ramp.appendChild(i); });
    ramp.appendChild(document.createTextNode('more page views (log scale, most: ' + fmt(max) + '; country from the browser\'s time zone)'));
    return el('div', null, s, ramp);
  }

  function filterBar() {
    var bar = el('div', { class: 'bar', role: 'group', 'aria-label': 'Filters' }), n = Object.keys(S.pick).length;
    bar.appendChild(el('span', { class: 'small', text: 'Days:' }));
    bar.appendChild(el('button', { class: 'chip' + (n ? '' : ' on'), 'aria-pressed': String(!n), onclick: function () { S.pick = {}; draw(); }, text: 'All ' + S.days.length }));
    bar.appendChild(el('button', { class: 'chip', onclick: function () { S.pick = {}; S.days.slice(-7).forEach(function (d) { S.pick[d.day] = true; }); draw(); }, text: 'Last 7' }));
    if (n) bar.appendChild(el('span', { class: 'small', text: n + ' picked: ' + Object.keys(S.pick).sort().join(', ') }));
    if (FORK) bar.appendChild(el('span', { class: 'small', text: '  Site:' }));
    (FORK ? [['both', 'Both'], ['main', 'Main site'], ['fork', 'Fork']] : []).forEach(function (o) { bar.appendChild(el('button', { class: 'chip' + (S.site === o[0] ? ' on' : ''), 'aria-pressed': String(S.site === o[0]), onclick: function () { S.site = o[0]; draw(); }, text: o[1] })); });
    return bar;
  }
  function pageRows(A) { return Object.keys(A.pages).map(function (k) { return A.pages[k]; }).filter(function (p) { return siteOk(p.path); }).sort(function (a, b) { return b.views - a.views; }); }

  function pageOverview(root, A) {
    var T = A.totals, tiles = el('div', { class: 'tiles' }), bots = sumBots({ bots: A.bots });
    [[T.views, 'page views'], [T.reads, 'reads (left the page)'], [T.reads_10s, 'reads of 10 s or more'], [A.visitors.unique, 'visitor-days (unique per day, summed)'], [A.visitors.returning, 'returning on a later day'], [bots, 'automated, kept apart']].forEach(function (x) { tiles.appendChild(el('div', { class: 'tile' }, el('b', { text: fmt(x[0]) }), el('span', { text: x[1] }))); });
    root.appendChild(tiles);
    var g = el('div', { class: 'grid' });
    var d = card('c12', 'Page views per day (click a day to filter)'); g.appendChild(d);
    var p = card('c6', 'Top pages'); p.appendChild(bars(pageRows(A).slice(0, 8).map(function (x) { return [x.path, x.views]; }), T.views)); g.appendChild(p);
    var h = card('c6', 'Hours of the day (UTC)'); g.appendChild(h);
    var m = card('c12', 'Where readers are'); g.appendChild(m);
    root.appendChild(g);
    d.appendChild(dayChart(d.clientWidth - 32)); h.appendChild(hourChart(A, h.clientWidth - 32)); m.appendChild(worldMap(A));
  }
  // Journeys: page-to-page steps of visits (a visitor id's views in order, split after 30 minutes without one), as a
  // flow of columns, one per step. Counts only, made by the drain (obs_lib._journeys): no visitor id or time is here.
  function flowChart(steps, width) {
    var MAXS = 6, cols = [], links = [], i;
    for (i = 0; i <= MAXS; i++) cols.push({});
    steps.forEach(function (x) {
      if (x.step > MAXS) return;
      cols[x.step - 1][x.from] = (cols[x.step - 1][x.from] || 0) + x.n;
      if (x.to !== '(left)' && x.to !== '(more)') links.push(x);
    });
    while (cols.length && !Object.keys(cols[cols.length - 1]).length) cols.pop();
    if (!cols.length) return el('p', { class: 'empty', text: 'No visits with a visitor id in the days picked.' });
    var W = Math.max(360, width), pad = 10, colW = 12, gapY = 6, top = 26, H0 = 0;
    var order = cols.map(function (c) { return Object.keys(c).sort(function (a, b) { return c[b] - c[a] || (a < b ? -1 : 1); }); });
    var tot = cols.map(function (c) { var t = 0; for (var k in c) t += c[k]; return t; }), maxT = Math.max.apply(null, tot);
    var H = 360, scale = (H - top - 10 - gapY * Math.max.apply(null, order.map(function (o) { return o.length; }))) / maxT;
    if (scale > 26) scale = 26; if (scale < 3) scale = 3;
    var xs = cols.map(function (_, k) { return pad + k * ((W - 2 * pad - colW - 150) / Math.max(1, cols.length - 1)); });
    var pos = cols.map(function (c, k) { var y = top, m = {}; order[k].forEach(function (p) { m[p] = { y: y, h: Math.max(2, c[p] * scale), out: 0, inn: 0 }; y += m[p].h + gapY; }); H0 = Math.max(H0, y); return m; });
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + (H0 + 8), width: '100%', role: 'img', 'aria-label': 'Journeys: pages at each step of a visit, and where visitors went next' });
    cols.forEach(function (_, k) { s.appendChild(svg('text', { x: xs[k], y: 14 }, 'Step ' + (k + 1))); });
    links.sort(function (a, b) { return b.n - a.n; }).forEach(function (x) {
      var k = x.step - 1, a = pos[k][x.from], b = pos[k + 1] && pos[k + 1][x.to]; if (!a || !b) return;
      var h = x.n * scale, y1 = a.y + a.out + h / 2, y2 = b.y + b.inn + h / 2, x1 = xs[k] + colW, x2 = xs[k + 1], mx = (x1 + x2) / 2;
      a.out += h; b.inn += h;
      var path = svg('path', { d: 'M' + x1 + ',' + y1 + ' C' + mx + ',' + y1 + ' ' + mx + ',' + y2 + ' ' + x2 + ',' + y2, fill: 'none', stroke: isFork(x.from) ? 'var(--g2)' : 'var(--g1)', 'stroke-opacity': 0.28, 'stroke-width': Math.max(1, h) });
      path.addEventListener('mousemove', function (e) { showTip(e, 'Step ' + x.step + ': ' + x.from + ' → ' + x.to + ': ' + fmt(x.n) + ' visit(s)'); }); path.addEventListener('mouseleave', hideTip);
      s.appendChild(path);
    });
    cols.forEach(function (c, k) {
      order[k].forEach(function (p) {
        var n = pos[k][p], left = 0;
        steps.forEach(function (x) { if (x.step === k + 1 && x.from === p && x.to === '(left)') left += x.n; });
        var r = svg('rect', { x: xs[k], y: n.y, width: colW, height: n.h, fill: isFork(p) ? 'var(--g2)' : 'var(--g1)', rx: 2 });
        r.addEventListener('mousemove', function (e) { showTip(e, 'Step ' + (k + 1) + ': ' + p + ': ' + fmt(c[p]) + ' visit(s)' + (left ? ', ' + fmt(left) + ' left here' : '')); }); r.addEventListener('mouseleave', hideTip);
        s.appendChild(r);
        if (left) s.appendChild(svg('rect', { x: xs[k] + colW, y: n.y + n.h - left * scale, width: 5, height: Math.max(1, left * scale), fill: 'var(--g4)' }));
        if (n.h >= 10 || order[k].length < 8) s.appendChild(svg('text', { x: xs[k] + colW + 8, y: n.y + Math.min(n.h, 22) / 2 + 4 }, p.length > 26 ? '…' + p.slice(-25) : p));
      });
    });
    return el('div', { class: 'scroll' }, s, el('div', { class: 'legend' },
      el('span', null, (function () { var i = el('i'); i.style.background = 'var(--g1)'; return i; })(), 'main site'),
      FORK ? el('span', null, (function () { var i = el('i'); i.style.background = 'var(--g2)'; return i; })(), 'fork') : null,
      el('span', null, (function () { var i = el('i'); i.style.background = 'var(--g4)'; return i; })(), 'left the site at this step')));
  }
  // Automated visitors: which pages each class reached, against every page seen in the days picked (people's or not).
  function coverage(A) {
    var all = {}; Object.keys(A.pages).forEach(function (p) { all[p] = 1; });
    var classes = Object.keys(A.cover).sort(); classes.forEach(function (c) { for (var p in A.cover[c]) all[p] = 1; });
    var pages = Object.keys(all).filter(siteOk).sort();
    if (!classes.length) return el('p', { class: 'empty', text: 'No automated visitors in the days picked. The synthetic walker (tools/obs_walk.mjs) tags every page ?via=synthetic-<name>.' });
    var head = ['Class'].concat(['Pages reached', 'Of all pages seen', 'Views']);
    var rows = classes.map(function (c) { var n = 0, v = 0; pages.forEach(function (p) { if (A.cover[c][p]) { n++; v += A.cover[c][p]; } }); return [c, n, pages.length ? Math.round(100 * n / pages.length) + '%' : '', v]; });
    var miss = (A.cover.synthetic ? pages.filter(function (p) { return !A.cover.synthetic[p]; }) : []);
    return el('div', null, table(head, rows), A.cover.synthetic ? el('p', { class: 'small', text: miss.length ? 'Pages people reached that the synthetic walker did not: ' + miss.join(', ') : 'The synthetic walker reached every page seen in the days picked.' }) : null);
  }
  function pageJourneys(root, A) {
    var bar = el('div', { class: 'bar', role: 'group', 'aria-label': 'Whose journeys' });
    bar.appendChild(el('span', { class: 'small', text: 'Whose journeys:' }));
    [['people', 'People'], ['automated', 'Automated (synthetic, webdriver, bots)']].forEach(function (o) { bar.appendChild(el('button', { class: 'chip' + (S.who === o[0] ? ' on' : ''), 'aria-pressed': String(S.who === o[0]), onclick: function () { S.who = o[0]; draw(); }, text: o[1] })); });
    root.appendChild(bar);
    var J = S.who === 'people' ? A.j : A.ja, ok = function (p) { return siteOk(p); };
    var steps = Object.keys(J.steps).map(function (k) { var a = k.split('\u0001'); return { step: +a[0], from: a[1], to: a[2], n: J.steps[k] }; }).filter(function (x) { return ok(x.from); });
    var paths = sorted(J.paths).filter(function (x) { return ok(x[0]); });
    var one = J.per['1'] || 0, pages = 0; for (var k in J.per) pages += (parseInt(k, 10) || 0) * J.per[k];
    var tiles = el('div', { class: 'tiles' });
    [[J.visits, 'visits (visitor ids, 30-minute gaps)'], [J.visits ? (pages / J.visits).toFixed(1) : '0', 'pages per visit (6+ counted as 6)'], [J.visits ? Math.round(100 * one / J.visits) + '%' : '0%', 'left after one page'], [J.noid, 'views without a visitor id (not in journeys)']].forEach(function (x) { tiles.appendChild(el('div', { class: 'tile' }, el('b', { text: typeof x[0] === 'number' ? fmt(x[0]) : x[0] }), el('span', { text: x[1] }))); });
    root.appendChild(tiles);
    var g = el('div', { class: 'grid' });
    var f = card('c12', 'How visits move through the site (hover for counts)'); g.appendChild(f);
    var en = card('c4', 'Where visits start'); en.appendChild(bars(sorted(J.entries).filter(function (x) { return ok(x[0]); }), J.visits)); g.appendChild(en);
    var ex = card('c4', 'Where visits end'); ex.appendChild(bars(sorted(J.exits).filter(function (x) { return ok(x[0]); }), J.visits)); g.appendChild(ex);
    var pv = card('c4', 'Pages per visit'); pv.appendChild(bars(Object.keys(J.per).sort(function (a, b) { return parseInt(a, 10) - parseInt(b, 10); }).map(function (k) { return [k + (k === '1' ? ' page' : ' pages'), J.per[k]]; }), J.visits)); g.appendChild(pv);
    if (S.who === 'automated') { var cv = card('c12', 'Automated visitors: site coverage'); cv.appendChild(coverage(A)); g.appendChild(cv); }
    var t = card('c12', 'The most common paths'); t.appendChild(paths.length ? table(['Path (first six pages)', 'Visits'], paths.slice(0, 25)) : el('p', { class: 'empty', text: 'No visits in the days picked.' })); g.appendChild(t);
    g.appendChild(el('section', { class: 'card c12' }, el('p', { class: 'small', text: 'Counts of visits, not people: a visit is one anonymous visitor id\'s page views in order, split where 30 minutes pass without one. Automated visitors are kept apart (switch above); our own synthetic walkers are classed synthetic by their ?via=synthetic-<name> tag. Browsers under Do Not Track, Global Privacy Control or Pause, and those without an id, are not here. Journeys that cross midnight UTC count as two. With so few visits, a path seen once is one visit.' })));
    root.appendChild(g);
    f.appendChild(flowChart(steps, f.clientWidth - 32));
  }
  function pagePages(root, A) {
    var c = card('c12', 'Pages (' + ({ both: 'main site and fork', main: 'main site only', fork: 'fork only' })[S.site] + ')'), rows = pageRows(A), one = selected().length === 1;
    c.appendChild(el('p', { class: 'small', text: (FORK ? 'Fork pages are those under ' + FORK + '. ' : '') + 'Median seconds visible is shown for a single day; over several days, the range of the daily medians.' }));
    c.appendChild(rows.length ? table(['Page', 'Views', 'Reads', 'Reads of 10 s or more', one ? 'Median seconds visible' : 'Daily medians (s)'], rows.map(function (p) {
      var m = p.medians.slice().sort(function (a, b) { return a - b; });
      return [p.path, p.views, p.reads, p.reads_10s, !m.length ? '' : one || m[0] === m[m.length - 1] ? String(m[0]) : m[0] + ' to ' + m[m.length - 1]];
    })) : el('p', { class: 'empty', text: 'No pages for this site in the days picked.' }));
    root.appendChild(el('div', { class: 'grid' }, c));
  }
  function pageAudience(root, A) {
    var g = el('div', { class: 'grid' }), T = A.totals.views;
    var hs = card('c12', 'Sites: which address each visit came from (client v1.5.0 on)');
    var hrows = Object.keys(A.hosts).sort(function (a, b) { return (A.hosts[b].views || 0) - (A.hosts[a].views || 0); }).map(function (k) { var h = A.hosts[k]; return [k, h.views || 0, h.reads || 0, h.reads_10s || 0, h.visitors || 0]; });
    hs.appendChild(hrows.length ? table(['Site address', 'Views', 'Reads', 'Reads of 10 s or more', 'Visitors (summed per day)'], hrows) : el('p', { class: 'empty', text: 'No views in the days picked.' }));
    hs.appendChild(el('p', { class: 'small', text: '(not recorded) is every view sent before client v1.5.0, which added the address to each note.' }));
    g.appendChild(hs);
    var src = card('c4', 'Where readers came from'); src.appendChild(bars(sorted({ 'direct or unknown': A.sources.direct || 0, 'another page of this site': A.sources.internal || 0 }).concat(sorted(A.other)), T)); g.appendChild(src);
    var sc = card('c4', 'Screens'); sc.appendChild(bars(sorted(A.screens), T)); g.appendChild(sc);
    var v = card('c4', 'Visitors (anonymous ids kept in the browser)'); v.appendChild(table(['', 'Count'], [['unique per day, summed', A.visitors.unique || 0], ['new', A.visitors.new || 0], ['returning (seen on an earlier day)', A.visitors.returning || 0], ['views from browsers without an id', A.visitors.views_without_id || 0]])); g.appendChild(v);
    var m = card('c12', 'Countries'); g.appendChild(m);
    var t = card('c12', 'Every country'); t.appendChild(table(['Country', 'Page views'], sorted(A.countries).map(function (c) { return [country(c[0]), c[1]]; }))); g.appendChild(t);
    var b = card('c12', 'Automated visitors, kept apart (by the class they declare)'); b.appendChild(bars(sorted(A.bots))); g.appendChild(b);
    root.appendChild(g); m.appendChild(worldMap(A));
  }
  function pageExplore(root) {
    var go = function () { window.OBSExplore.render(root, { sg: S.sg, writable: S.writable, ui: S.ui, loadJs: S.loadJs }); };
    if (window.OBSExplore) go(); else S.loadJs(S.ui + 'app/explore.js').then(go, function (e) { root.appendChild(el('p', { class: 'small', text: 'Explore could not be loaded: ' + ((e && e.message) || e) })); });
  }
  function pageEvents(root, A) {
    var g = el('div', { class: 'grid' });
    var e = card('c6', 'Usage events'); e.appendChild(bars(sorted(A.events))); g.appendChild(e);
    var v = card('c6', 'Event values'); v.appendChild(bars(sorted(A.values))); g.appendChild(v);
    var au = {}; selected().forEach(function (d) { var ae = (d.automated && d.automated.events) || {}; Object.keys(ae).forEach(function (cls) { Object.keys(ae[cls]).forEach(function (nm) { var k = nm + ' (' + cls + ')'; au[k] = (au[k] || 0) + ae[cls][nm]; }); }); });
    var a2 = card('c12', 'Steps by automated visitors, kept apart'); a2.appendChild(Object.keys(au).length ? bars(sorted(au)) : el('p', { class: 'small', text: 'None in the days picked.' })); g.appendChild(a2);
    var n = card('c12', 'What they are'); n.appendChild(el('p', { class: 'small', text: CFG.events_about || 'The steps this site counts, by name: never the content of a step, a name, an email or an account id.' })); g.appendChild(n);
    root.appendChild(g);
  }
  function pageDays(root) {
    var c = card('c12', 'Every day');
    c.appendChild(table(['Day', 'Views', 'Reads', 'Reads of 10 s or more', 'Page loads', 'Median seconds visible', 'Visitors', 'Automated'], S.days.slice().reverse().map(function (d) { var t = d.totals; return [d.day, t.views, t.reads, t.reads_10s, t.page_loads, t.median_visible_s == null ? '' : String(t.median_visible_s), (d.visitors || {}).unique || 0, sumBots(t)]; })));
    root.appendChild(el('div', { class: 'grid' }, c));
  }
  function pageMethod(root) {
    var c = card('c12', 'How it is made');
    c.appendChild(el('ol', null, [
      'Every public page of the site seals a small note in the reader\'s browser (sg-obs, from Site__Template__Observability) and appends it to a write-only lane of a private vault on SG/Send. Nothing is sent under Do Not Track, Global Privacy Control or Pause.',
      'tools/obs_drain.py opens the notes, keeps only fields that pass strict checks, adds the rows to the private data vault by day, and rebuilds days/<day>.json and latest.json in this report vault. It runs by hand or on a schedule, never in the browser.',
      'This app reads only those daily files, in this browser: counts per day, never a row. So the filters are days (and site, main or fork, where the report has a fork); a country or a page cannot filter the other charts, because the counts are not kept per pair.',
      'Counts are indicative: the lanes are public, so anyone can write a note. Declared bots are kept apart; undeclared crawlers still count as views, so reads of 10 s or more are the measure they do not inflate.'
    ].map(function (t) { return el('li', { text: t }); })));
    c.appendChild(el('p', { class: 'small', text: 'Ported from the PHP October 2026 newsroom\'s vault apps (dev@php.newsroom); the in-app drain from PrompTugal\'s observability explorer. Map: Natural Earth (public domain), 1:50m, Equal Earth projection. App v' + VERSION + '.' }));
    root.appendChild(el('div', { class: 'grid' }, c));
  }

  function draw() {
    var m = S.mount; m.textContent = '';
    var w = el('div', { class: 'pa' }), sel = selected(), A = combine(sel);
    w.appendChild(el('h1', { text: CFG.title }));
    w.appendChild(el('p', { class: 'lead', text: (CFG.lead ? CFG.lead + ' ' : '') + 'Counts from the anonymous, sealed notes the site sends, rebuilt at every drain. Built ' + String(S.latest.built || '').replace('T', ' ').replace('Z', ' UTC') + '; ' + S.days.length + ' day(s) since ' + (S.days[0] ? S.days[0].day : '') + '.' }));
    var nav = el('nav', { class: 'nav' });
    PAGES.forEach(function (p) { nav.appendChild(el('button', { class: S.page === p[0] ? 'on' : null, 'aria-current': S.page === p[0] ? 'page' : null, onclick: function () { S.page = p[0]; draw(); }, text: p[1] })); });
    w.appendChild(nav);
    nav.appendChild(el('span', { style: 'flex:1' }));
    if (S.writable) nav.appendChild(el('a', { href: '#', class: 'drlink', role: 'button', 'aria-expanded': String(!!S.drainOpen), onclick: function (e) { e.preventDefault(); toggleDrain(); }, text: S.drainOpen ? 'Hide the drain' : '⬇ Drain now (keeper)' }));
    else nav.appendChild(el('span', { class: 'small', title: 'Draining writes to the vaults, so it needs this vault opened with its vault key, not a read key.', text: 'Read-only: open with the vault key to drain' }));
    if (S.drainOpen && S.drainBox) w.appendChild(S.drainBox);
    if (S.page !== 'days' && S.page !== 'method' && S.page !== 'explore') w.appendChild(filterBar());
    var body = el('div'); w.appendChild(body);
    w.appendChild(el('footer', { text: (CFG.identity ? 'People may choose to share their email and account id (the site asks them); those appear only under Shared identity. ' : '') + 'Counts only. No row, visitor code, IP address, cookie or time finer than the hour is in this vault. Readers are a floor: Do Not Track, Global Privacy Control, Pause and blockers send nothing. Every note is an untrusted claim: the lane tokens are public.' }));
    m.appendChild(w);
    ({ overview: pageOverview, explore: pageExplore, journeys: pageJourneys, pages: pagePages, audience: pageAudience, events: pageEvents, days: pageDays, method: pageMethod })[S.page](body, A);
  }
  // The in-app drain (app/drain.js), loaded only when asked for; its panel survives redraws.
  async function toggleDrain() {
    if (S.drainOpen) { S.drainOpen = false; draw(); return; }
    try {
      if (!window.MKSDrain) await S.loadJs(S.ui + 'app/drain.js');
      if (S.bridge && window.MKSDrain.useBridge) window.MKSDrain.useBridge(S.bridge); else if (S.keeper && window.MKSDrain.setKeys) window.MKSDrain.setKeys(S.keeper);
      if (!S.drainBox) S.drainBox = window.MKSDrain.panel(function () {});
      S.drainOpen = true; draw();
    } catch (e) { alert('The drain could not be loaded: ' + ((e && e.message) || e)); }
  }
  async function render(opts) {
    S.mount = opts.mount; S.sg = opts.sg || null;
    S.ui = opts.ui || '';
    // v0.5.1 (Dinis, 23 Dec: "you need to detect if the vault is opened as read only ... and not allow draining, since you
    // will not be able to commit the changes"): the drain is offered only when the host says this vault is writable.
    S.writable = false;
    try { var w = opts.sg && opts.sg.app ? opts.sg.app.writable : false; S.writable = !!(w && typeof w.then === 'function' ? await w : (typeof w === 'function' ? await w() : w)); } catch (e) { S.writable = false; }   // v0.5.0: where this UI's own files are, e.g. 'ui/' when the UI vault is linked into a report vault (ViV)
    if (!document.getElementById('pa-css')) document.head.appendChild(el('style', { id: 'pa-css', text: CSS }));
    tip = document.getElementById('pa-tip') || document.body.appendChild(el('div', { class: 'tip', id: 'pa-tip' }));
    // From the PHP telemetry dashboard: try the path as written and vault-absolute, and retry while the vault connects.
    var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    var readOnce = async function (p) {
      if (opts.sg && opts.sg.vfs && opts.sg.vfs.readText) { var last; for (var q of [p, '/' + p]) { try { return await opts.sg.vfs.readText(q); } catch (e) { last = e; } } throw last; }
      var r = await fetch(p, { cache: 'no-store' }); if (!r.ok) throw new Error(p + ': ' + r.status); return r.text();
    };
    var readText = async function (p) {
      var waits = [0, 500, 1000, 2000, 4000], last;
      for (var i = 0; i < waits.length; i++) { if (waits[i]) await sleep(waits[i]); try { return await readOnce(p); } catch (e) { last = e; if (!opts.sg) break; } }
      throw last;
    };
    var read = function (p) { return readText(p).then(JSON.parse); };
    S.loadJs = opts.sg && opts.sg.loadJs ? function (p) { return opts.sg.loadJs(p); } : function (p) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = p; s.onload = ok; s.onerror = function () { no(new Error(p + ' could not be loaded')); }; document.head.appendChild(s); }); };
    // v0.7.0: per-site settings (report.json: title, lead, fork) and, when opened writable, the keeper's drain keys
    // (keeper/obs-keeper.json: host, data_vault_key, enum_key), so the vault key alone is enough to drain (Dinis, 24 Dec 2026).
    try { var rc = await read('report.json'); if (rc.title) CFG.title = String(rc.title); if (rc.lead) CFG.lead = String(rc.lead); if (rc.fork) FORK = String(rc.fork); if (rc.events_about) CFG.events_about = String(rc.events_about); CFG.identity = !!rc.identity; } catch (e) { }
    // v0.8.0: inside SG/App the drain goes through the host (sg.append with the linked data/ vault); keeper/obs-keeper.json is
    // only for static hosting, where the page may call SG/Send itself.
    S.bridge = (S.writable && opts.sg && opts.sg.append) ? opts.sg : null;
    if (S.writable && !S.bridge) { try { S.keeper = await read('keeper/obs-keeper.json'); } catch (e) { S.keeper = null; } }
    var both = await Promise.all([read('latest.json'), read(S.ui + 'app/world.json')]);
    S.latest = both[0]; S.world = both[1];
    var names = (S.latest.days || []).map(function (d) { return d.day; }).filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); });
    S.days = (await Promise.all(names.map(function (d) { return read('days/' + d + '.json').catch(function () { return null; }); }))).filter(Boolean);
    draw();
    var t; addEventListener('resize', function () { clearTimeout(t); t = setTimeout(function () { if (S.page === 'overview' || S.page === 'audience' || S.page === 'journeys') draw(); }, 150); });
  }
  window.MKSDashboard = { version: VERSION, render: render };
})();
