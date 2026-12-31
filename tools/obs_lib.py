"""sg-obs: validation and daily aggregates (no network, no vaults; tested by test_obs.py).

Every record on a lane is an untrusted claim: the lane tokens and the key are public, so anyone can write. `clean`
keeps only the fields sg-obs.js sends, each checked against a strict pattern, and drops the record if any required
field fails. Nothing a record carries is ever rendered as HTML without escaping.
"""
import collections, datetime, hashlib, html, json, os, re, statistics

SCREENS = {'phone', 'tablet', 'desktop'}
AGENTS = {'webdriver', 'headless', 'googlebot', 'bingbot', 'bot', 'synthetic'}   # v1.7.0: a synthetic user marked by the page
RE_PV = re.compile(r'^[0-9a-f]{8}$')
RE_HOST = re.compile(r'^[a-z0-9.-]{1,100}(:[0-9]{1,5})?$')
RE_TAG = re.compile(r'^[a-z0-9._-]{1,40}$')
RE_VER = re.compile(r'^[A-Za-z0-9._-]{1,20}$')
RE_SEC = re.compile(r'^[A-Za-z0-9_-]{1,64}$')
RE_REASON = re.compile(r'^[a-z_-]{1,30}$')
RE_VID = re.compile(r'^[0-9a-f]{16}$')
RE_CC = re.compile(r'^[A-Z]{2}$')
RE_NAME = re.compile(r'^[a-z][a-z0-9_.-]{0,39}$')
RE_VALUE = re.compile(r'^[a-z0-9_.-]{1,24}$')
RE_PATH = re.compile(r'^/[^\s?#<>"\\]{0,199}$')
RE_EMAIL = re.compile(r'^[^@\s<>"]{1,64}@[^@\s<>"]{1,189}$')   # v1.6.0: shared only by the person's choice
RE_ACCOUNT = re.compile(r'^[A-Za-z0-9._:@-]{1,64}$')
RE_PERSON = re.compile(r"^[^\W\d_](?:[^\W\d_]|[ .'-]){0,79}$")   # v1.7.0: a tester's name, letters of any script
ENGAGED = 10   # a read with at least this many seconds visible: a measure that a fast crawl does not inflate
MIN = 5   # a referrer or link tag seen fewer times than this is folded into "other"


def _share(x):
    if isinstance(x, bool) or not isinstance(x, (int, float)) or not 0 <= x <= 1: return None
    return round(round(x * 20) / 20, 2)


def clean(ev, sites, identity=False):
    """The record as sg-obs.js v1 sends it, or None. Unknown keys are dropped, never kept. email and account (v1.6.0) are
    kept only when the site's config turns identity on (identity=True); otherwise they are dropped like any unknown key."""
    if not isinstance(ev, dict) or ev.get('v') != 1 or ev.get('type') not in ('view', 'read', 'event'): return None
    if ev.get('site') not in sites: return None
    path, pv, ref, screen = ev.get('path'), ev.get('pv'), ev.get('ref'), ev.get('screen')
    if not isinstance(path, str) or not RE_PATH.match(path): return None
    if not isinstance(pv, str) or not RE_PV.match(pv): return None
    if not isinstance(ref, str) or not (ref in ('', 'self') or RE_HOST.match(ref)): return None
    if screen not in SCREENS: return None
    out = {'v': 1, 'type': ev['type'], 'site': ev['site'], 'path': path, 'pv': pv, 'ref': ref, 'screen': screen}
    if isinstance(ev.get('ver'), str) and RE_VER.match(ev['ver']): out['ver'] = ev['ver']
    if isinstance(ev.get('via'), str) and RE_TAG.match(ev['via']): out['via'] = ev['via']
    if ev.get('input') in ('yes', 'no'): out['input'] = ev['input']   # client v1.6.4: a trusted input on this page load
    if ev.get('agent') in AGENTS: out['agent'] = ev['agent']
    if isinstance(ev.get('country'), str) and RE_CC.match(ev['country']): out['country'] = ev['country']   # v1.2.0: from the browser's time zone
    if isinstance(ev.get('host'), str) and RE_HOST.match(ev['host']): out['host'] = ev['host']   # v1.5.0: the site address it came from
    if isinstance(ev.get('vid'), str) and RE_VID.match(ev['vid']): out['vid'] = ev['vid']
    if identity:
        if isinstance(ev.get('email'), str) and len(ev['email']) <= 254 and RE_EMAIL.match(ev['email']): out['email'] = ev['email'].lower()
        if isinstance(ev.get('account'), str) and RE_ACCOUNT.match(ev['account']): out['account'] = ev['account']
        if isinstance(ev.get('person_name'), str) and RE_PERSON.match(ev['person_name']): out['person_name'] = ev['person_name']   # v1.3.0: anonymous visitor id, random, kept in the browser
    if ev['type'] == 'event':
        if not isinstance(ev.get('name'), str) or not RE_NAME.match(ev['name']): return None
        out['name'] = ev['name']
        if 'value' in ev:
            if not isinstance(ev['value'], str) or not RE_VALUE.match(ev['value']): return None
            out['value'] = ev['value']
    if ev['type'] == 'read':
        vs = ev.get('visible_s')
        if isinstance(vs, bool) or not isinstance(vs, int) or not 0 <= vs <= 3600: return None
        out['visible_s'] = vs
        for k in ('scroll', 'scrolled', 'read'):
            s = _share(ev.get(k))
            if s is not None: out[k] = s
        sec = ev.get('sections')
        if isinstance(sec, dict) and isinstance(sec.get('read'), list) and isinstance(sec.get('of'), int) and 0 <= sec['of'] <= 999:
            ids = [s for s in sec['read'][:60] if isinstance(s, str) and RE_SEC.match(s)]
            out['sections'] = {'read': sorted(set(ids)), 'of': sec['of']}
        m = ev.get('meter')
        if isinstance(m, dict):
            mm = {k: m[k] for k in ('useful', 'more', 'detail') if isinstance(m.get(k), int) and not isinstance(m.get(k), bool) and 1 <= m[k] <= 5}
            if isinstance(m.get('declined'), str) and RE_REASON.match(m['declined']): mm['declined'] = m['declined']
            if mm: out['meter'] = mm
    return out


def received(file_id):
    """The lane's receive time (ms since 1970, the file id's prefix) as an ISO minute, or None (also for a number outside
    2020 to 2100 or a non-ASCII digit, so a hostile id cannot crash the drain)."""
    head = str(file_id).split('_', 1)[0]
    if not (head.isascii() and head.isdigit()) or len(head) > 15: return None
    ms = int(head)
    if not 1577836800000 <= ms < 4102444800000: return None
    return datetime.datetime.fromtimestamp(ms / 1000, datetime.timezone.utc).strftime('%Y-%m-%dT%H:%MZ')


def _fold(counter, n=MIN):
    keep = {k: v for k, v in counter.most_common() if v >= n}
    other = sum(v for k, v in counter.items() if v < n)
    if other: keep['other'] = other
    return keep


def _median(xs):
    return round(statistics.median(xs), 2) if xs else None


def aggregate(rows, day, site, earlier_vids=frozenset(), country_min=0, dropped=None, alone=None):
    """One day's report from that day's clean rows (each with '_at'). Counts only; no row, no page-load id, no visitor id.
    earlier_vids: visitor ids seen on earlier days, to count returning visitors."""
    seen, uniq = set(), []
    for r in (dict(x) for x in rows):                                     # one view and one read per page load at most
        k = (r['pv'], r['type'], r['path']) if r['type'] != 'event' else ('event', r.get('_f') or id(r))
        if k in seen: continue                         # events may repeat in a page load; the drain already drops copies by file id
        seen.add(k); uniq.append(r)
    paths = collections.defaultdict(set)
    for r in uniq: paths[r['pv']].add(r['path'])
    reused = {pv for pv, ps in paths.items() if len(ps) > 1}   # a page-load id is fresh on every load: one on many pages is automation
    for r in uniq:
        if r.get('burst') and 'agent' not in r: r['agent'] = 'burst'   # limits: a flood window, kept apart from people
        if str(r.get('via', '')).startswith('synthetic'): r['agent'] = 'synthetic'   # v1.5: our own walkers tag every page ?via=synthetic...
        elif r['pv'] in reused and 'agent' not in r: r['agent'] = 'reused-id'
    people = [r for r in uniq if 'agent' not in r]
    bots = collections.Counter(r['agent'] for r in uniq if 'agent' in r and r['type'] == 'view')
    views = [r for r in people if r['type'] == 'view']
    reads = [r for r in people if r['type'] == 'read']
    pages = collections.defaultdict(lambda: {'views': 0, 'reads': 0, '_vis': [], '_read': [], '_scroll': [], 'sections': collections.Counter(),
                                             'useful': collections.Counter(), 'declined': collections.Counter()})
    for r in views: pages[r['path']]['views'] += 1
    for r in reads:
        p = pages[r['path']]; p['reads'] += 1; p['_vis'].append(r['visible_s']); p['_scroll'].append(r.get('scroll', 0))
        if 'read' in r: p['_read'].append(r['read'])
        for s in r.get('sections', {}).get('read', []): p['sections'][s] += 1
        m = r.get('meter', {})
        if 'useful' in m: p['useful'][str(m['useful'])] += 1
        if 'declined' in m: p['declined'][m['declined']] += 1
    page_rows = []
    for path, p in sorted(pages.items(), key=lambda kv: (-kv[1]['views'], kv[0])):
        page_rows.append({'path': path, 'views': p['views'], 'reads': p['reads'], 'reads_10s': sum(1 for v in p['_vis'] if v >= ENGAGED), 'median_visible_s': _median(p['_vis']),
                          'median_read': _median(p['_read']), 'median_scroll': _median(p['_scroll']),
                          'sections_read': dict(p['sections'].most_common()), 'useful': dict(sorted(p['useful'].items())),
                          'declined': dict(p['declined'].most_common())})
    evs = [r for r in people if r['type'] == 'event']
    ev_names = collections.Counter(r['name'] for r in evs)
    ev_values = collections.Counter(f"{r['name']} = {r['value']}" for r in evs if 'value' in r)
    vids = {r['vid'] for r in people if 'vid' in r}
    visitors = {'unique': len(vids), 'returning': len(vids & set(earlier_vids)), 'new': len(vids - set(earlier_vids)),
                'views_without_id': sum(1 for r in views if 'vid' not in r)}
    refs = collections.Counter(r['ref'] for r in views if r['ref'] not in ('', 'self'))
    journeys = _journeys(views)
    by_host = collections.defaultdict(lambda: {'views': 0, 'reads': 0, 'reads_10s': 0, '_vids': set()})   # v1.5: which site address has what
    for r in views: h = by_host[r.get('host', '(not recorded)')]; h['views'] += 1; h['_vids'].add(r.get('vid'))
    for r in reads: h = by_host[r.get('host', '(not recorded)')]; h['reads'] += 1; h['reads_10s'] += 1 if r['visible_s'] >= ENGAGED else 0
    hosts = {k: {'views': v['views'], 'reads': v['reads'], 'reads_10s': v['reads_10s'], 'visitors': len(v['_vids'] - {None})} for k, v in sorted(by_host.items(), key=lambda kv: -kv[1]['views'])}
    auto_views = [r for r in uniq if 'agent' in r and r['type'] == 'view']
    automated = {'journeys': _journeys(auto_views),          # v1.5: automated visitors' visits, kept apart from people's
                 'pages': {a: dict(collections.Counter(r['path'] for r in auto_views if r['agent'] == a).most_common()) for a in sorted({r['agent'] for r in auto_views})},
                 'events': {a: dict(collections.Counter(r['name'] for r in uniq if r.get('agent') == a and r['type'] == 'event').most_common())   # automated visitors' steps, never in people's events
                            for a in sorted({r['agent'] for r in uniq if 'agent' in r and r['type'] == 'event'})}}
    ident = collections.defaultdict(lambda: {'views': 0, 'reads': 0, 'events': 0})   # v1.6.0: people who chose to share who they are
    for r in uniq:
        k = r.get('email') or r.get('account')
        if k: ident[k][{'view': 'views', 'read': 'reads', 'event': 'events'}[r['type']]] += 1
    hours = collections.Counter(r['_at'][11:13] for r in views if r.get('_at'))
    signs = human_signs(people)
    return {
        'schema': 'sg-obs/day/v1', 'site': site, 'day': day,
        'totals': {'views': len(views), 'reads': len(reads), 'reads_10s': sum(1 for r in reads if r['visible_s'] >= ENGAGED), 'page_loads': len({r['pv'] for r in people}),
                   'median_visible_s': _median([r['visible_s'] for r in reads]), 'bots': dict(bots.most_common())},
        'sources': {'direct': sum(1 for r in views if r['ref'] == ''), 'internal': sum(1 for r in views if r['ref'] == 'self'),
                    'other_sites': _fold(refs)},
        'via': _fold(collections.Counter(r['via'] for r in views if 'via' in r)),
        'visitors': visitors,
        'countries': _fold(collections.Counter(r.get('country', 'unknown') for r in views), country_min) if country_min else dict(collections.Counter(r.get('country', 'unknown') for r in views).most_common()),   # not folded by default (Dinis, 15 Dec 2026); a site may set country_min (send.sgit.ai: 5, security read round 56)
        'screens': dict(collections.Counter(r['screen'] for r in views).most_common()),
        'hours_utc': {h: hours[h] for h in sorted(hours)},
        'pages': page_rows,
        'events': {'by_name': dict(ev_names.most_common()), 'by_value': dict(ev_values.most_common())},
        'files': alone_summary(alone),                       # #853: counts per hour only, never rows
        'identity_steps': alone_summary(alone, None),        # sign-in, identity and key steps: counts per hour only, never rows
        'signs': signs,                                      # page loads that show a sign of a person (see human_signs)
        'hosts': hosts,
        'journeys': journeys,
        'automated': automated,
        'identified': dict(sorted(ident.items(), key=lambda kv: -kv[1]['views'])),
        'dropped': dict(dropped or {}),   # limits: notes not kept, by reason (undecryptable, rejected, flood)
        'note': f'Counts of anonymous claims: anyone can write to the lanes, so treat them as indicative. Referrers and link tags under {MIN} are folded into "other". Bots are counted apart, by the class they declare, and so is any page-load id seen on more than one page (reused-id: real browsers draw a fresh id on every load). Undeclared crawlers that draw fresh ids still count as views; reads of 10 s or more are the measure they do not inflate.',
    }


JOURNEY_GAP_MS, JOURNEY_STEPS = 30 * 60 * 1000, 6


def _journeys(views):
    """v1.5 (17 Dec 2026): how people move between pages, as counts only. A visit is one visitor id's page views in
    order of the lane's receive time (the file id's millisecond prefix), split where 30 minutes pass without a view.
    Out: visits, pages per visit, entry and exit pages, page-to-page steps (step i to i+1, '(left)' where the visit
    ends, '(more)' past six pages) and the most common paths. Never a visitor id, a page-load id or a time."""
    by_vid = collections.defaultdict(list)
    for r in views:
        if 'vid' not in r: continue
        head = str(r.get('_f', '')).split('_', 1)[0]
        if head.isdigit(): by_vid[r['vid']].append((int(head), r['path']))
    visits = []
    for seq in by_vid.values():
        seq.sort(); cur, last = [], None
        for t, path in seq:
            if last is not None and t - last > JOURNEY_GAP_MS: visits.append(cur); cur = []
            cur.append(path); last = t
        if cur: visits.append(cur)
    per, entries, exits, steps, paths = collections.Counter(), collections.Counter(), collections.Counter(), collections.Counter(), collections.Counter()
    for v in visits:
        per[str(len(v)) if len(v) < JOURNEY_STEPS else f'{JOURNEY_STEPS}+'] += 1
        entries[v[0]] += 1; exits[v[-1]] += 1
        w = v[:JOURNEY_STEPS]
        for i, path in enumerate(w):
            nxt = w[i + 1] if i + 1 < len(w) else ('(more)' if len(v) > JOURNEY_STEPS else '(left)')
            steps[(i + 1, path, nxt)] += 1
        paths[' → '.join(w) + (' → …' if len(v) > JOURNEY_STEPS else '')] += 1
    return {'visits': len(visits), 'views_without_id': sum(1 for r in views if 'vid' not in r),
            'pages_per_visit': {k: per[k] for k in sorted(per, key=lambda x: int(x.rstrip('+')))},
            'entries': dict(entries.most_common()), 'exits': dict(exits.most_common()),
            'steps': [{'step': a, 'from': b, 'to': c, 'visits': n} for (a, b, c), n in sorted(steps.items(), key=lambda kv: (kv[0][0], -kv[1], kv[0][1], kv[0][2]))],
            'paths': [{'path': k, 'visits': n} for k, n in paths.most_common(25)]}


E = lambda x: html.escape(str(x), quote=True)


def _bars(series, width=640, height=120):
    """An inline SVG bar chart of [(label, value)], no script."""
    if not series: return '<p>No data yet.</p>'
    top = max(v for _, v in series) or 1
    bw = width / len(series)
    bars = ''.join(f'<rect x="{i * bw + 1:.1f}" y="{height - 18 - (v / top) * (height - 30):.1f}" width="{max(bw - 2, 1):.1f}" height="{(v / top) * (height - 30):.1f}" fill="currentColor" opacity="0.75"><title>{E(l)}: {v}</title></rect>'
                   for i, (l, v) in enumerate(series))
    labels = ''.join(f'<text x="{i * bw + bw / 2:.1f}" y="{height - 4}" font-size="9" text-anchor="middle">{E(l)}</text>'
                     for i, (l, _) in enumerate(series) if len(series) <= 31 and (i % max(1, len(series) // 10) == 0))
    return f'<svg viewBox="0 0 {width} {height}" width="100%" role="img" aria-label="bar chart">{bars}{labels}</svg>'


def _table(head, rows):
    return '<table><thead><tr>' + ''.join(f'<th>{E(h)}</th>' for h in head) + '</tr></thead><tbody>' + \
        ''.join('<tr>' + ''.join(f'<td>{E(c) if c is not None else ""}</td>' for c in r) + '</tr>' for r in rows) + '</tbody></table>'


def render(days, site, stamp):
    """The report vault's index.html: the last 30 days and the latest day in detail. Static, no script."""
    days = sorted(days, key=lambda d: d['day'])
    last = days[-1] if days else None
    css = ('body{font:15px/1.5 system-ui,sans-serif;max-width:960px;margin:0 auto;padding:16px;color:#1d1d1f;background:#fff}'
           'h1{font-size:1.4em}h2{font-size:1.1em;margin-top:1.6em}table{border-collapse:collapse;width:100%;font-size:13px}'
           'td,th{border-bottom:1px solid #ddd;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f4f4f6}'
           '.k{display:inline-block;margin:0 1.2em .6em 0}.k b{font-size:1.4em;display:block}.dim{color:#666;font-size:13px}'
           'svg{color:#2a62c9}.wrap{overflow-x:auto}'
           '@media (prefers-color-scheme:dark){body{background:#151517;color:#eee}th{background:#26262a}td,th{border-color:#333}.dim{color:#aaa}svg{color:#7aa7ff}}')
    out = [f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
           f'<title>Readers of {E(site)}</title><style>{css}</style></head><body>',
           f'<h1>Readers of {E(site)}</h1><p class="dim">Built {E(stamp)} from the sealed, anonymous notes sg-obs sends (opening and leaving a page). '
           'No IP address or cookie is collected. Where the site turns it on, a random visitor code kept in the browser (for up to 30 days by default) links one visit to the next; otherwise nothing does. Counts are indicative: the lanes are public, so anyone can write a note.</p>']
    recent = days[-30:]
    out.append('<h2>Page views, last 30 days</h2>' + _bars([(d['day'][5:], d['totals']['views']) for d in recent]))
    out.append('<div class="wrap">' + _table(['Day', 'Views', 'Reads', 'Reads of 10 s or more', 'Page loads', 'Median seconds visible', 'Bot views'],
               [(d['day'], d['totals']['views'], d['totals']['reads'], d['totals'].get('reads_10s'), d['totals']['page_loads'], d['totals']['median_visible_s'],
                 sum(d['totals']['bots'].values())) for d in reversed(recent)]) + '</div>')
    if last:
        t = last['totals']
        out.append(f'<h2>{E(last["day"])} in detail</h2>')
        out.append(''.join(f'<span class="k"><b>{E(v)}</b>{E(k)}</span>' for k, v in
                           (('views', t['views']), ('reads', t['reads']), ('reads of 10 s or more', t.get('reads_10s', 0)), ('page loads', t['page_loads']), ('median seconds visible', t['median_visible_s'] or 0))))
        out.append('<h2>Hours (UTC)</h2>' + _bars(sorted(last['hours_utc'].items())))
        out.append('<h2>Pages</h2><div class="wrap">' + _table(['Page', 'Views', 'Reads', 'Reads of 10 s or more', 'Median seconds', 'Median share read', 'Median scroll', 'Sections read', 'Usefulness (1 to 5)', 'Declined'],
                   [(p['path'], p['views'], p['reads'], p.get('reads_10s'), p['median_visible_s'], p['median_read'], p['median_scroll'],
                     ', '.join(f'{k} {v}' for k, v in list(p['sections_read'].items())[:8]), ', '.join(f'{k}: {v}' for k, v in p['useful'].items()),
                     ', '.join(f'{k} {v}' for k, v in p['declined'].items())) for p in last['pages'][:200]]) + '</div>')
        s = last['sources']
        out.append('<h2>Where readers came from</h2>' + _table(['Source', 'Views'], [('direct or unknown', s['direct']), ('another page of this site', s['internal'])] + list(s['other_sites'].items())))
        ev = last.get('events') or {}
        il = (last.get('identity_steps') or {}).get('people') or {}
        if il: out.append('<h2>Sign-in, identities and keys (people)</h2>' + _table(['Step', 'Value', 'Count'], [(k, v, n if n >= 5 else 'fewer than 5') for k, vals in il.items() for v, n in vals.items()]))
        sg = last.get('signs') or {}
        if sg.get('page_loads'): out.append(f"<p>Page loads counted as people that show a sign of a person (an input, a read of 10 s or more, a scroll or a step): {sg['with_any_sign']} of {sg['page_loads']}.</p>")
        fl = (last.get('files') or {}).get('people') or {}
        if fl: out.append('<h2>Files sent (people)</h2>' + _table(['Step', 'Value', 'Count'], [(k, v, n if n >= 5 else 'fewer than 5') for k, vals in fl.items() for v, n in vals.items()]))
        if ev.get('by_name'): out.append('<h2>Usage events</h2>' + _table(['Event', 'Count'], list(ev['by_name'].items())) + (_table(['Event = value', 'Count'], list(ev['by_value'].items())) if ev.get('by_value') else ''))
        drp = last.get('dropped') or {}
        if drp: out.append('<h2>Notes not kept (limits)</h2>' + _table(['Reason', 'Notes'], sorted(drp.items())) + '<p>Undecryptable or rejected notes, and page loads with more notes than a browser can send (flood), are counted here, never kept. Burst windows are kept and counted apart from people; a burst window may hold real visits.</p>')
        aev = (last.get('automated') or {}).get('events') or {}
        if aev: out.append('<h2>Usage events by automated visitors (apart from people)</h2>' + _table(['Visitor class', 'Event', 'Count'], [(a, n, c) for a, names in aev.items() for n, c in names.items()]))
        if last['via']: out.append('<h2>Link tags</h2>' + _table(['Tag', 'Views'], list(last['via'].items())))
        vs = last.get('visitors') or {}
        if vs.get('unique'): out.append('<h2>Visitors (anonymous ids kept in the browser)</h2>' + _table(['Visitors', 'Count'], [('unique', vs['unique']), ('new', vs['new']), ('returning (seen on an earlier day)', vs['returning']), ('views from browsers without an id', vs['views_without_id'])]))
        if any(k != 'unknown' for k in last.get('countries', {})): out.append('<h2>Countries (estimated from the browser\'s time zone)</h2>' + _table(['Country', 'Views'], list(last['countries'].items())))
        out.append('<h2>Screens</h2>' + _table(['Screen', 'Views'], list(last['screens'].items())))
        if last['totals']['bots']: out.append('<h2>Declared bots (not in the counts above)</h2>' + _table(['Class', 'Views'], list(last['totals']['bots'].items())))
        out.append(f'<p class="dim">{E(last["note"])}</p>')
    out.append('<p class="dim">The data for each day is in days/&lt;day&gt;.json in this vault. Made by Site__Template__Observability.</p></body></html>')
    return '\n'.join(out)


# Issues__Send #853 (files sent as a KPI; four separate events, cl-1.security.semgrep 29 Dec 2026): these steps must not be
# joined again to each other or to a visit, by a field, by the order of rows, or by a commit. So the drain keeps no row of
# them at all: only counts per day, {hour: 'day', name, value, class, n}, in events/<day>.alone.json, and only for days that
# are over in UTC (a note of the current day stays pending until a later run). Per hour until 31 Dec 2026; folded since. Duplicates are avoided by marking the notes done on
# the host after the same push, as for every other note.
# Sign-in, identity and key steps (Dinis Cruz, 29 Dec 2026, in cl-1.observability's session: "Yes, add those counters")
# go the same way: one person has many identities (Send's PRINCIPLES.md), so a count must never tie two of them to one browser.
DETACHED_VALUES = {
    'file.sent': (), 'file.chosen': (), 'file.size': ('u1m', '1m', '2m', '4m', '8m', '16m', '32m', '64m', '128m', '256m', '512m', '1g'),
    'file.type': ('image', 'video', 'audio', 'pdf', 'text', 'doc', 'sheet', 'slides', 'archive', 'code', 'other'),
    'file.way': ('direct', 'parts', 'drive', 'picture', 'several'),
    'signin.done': ('browser', 'google', 'vault', 'key', 'other'), 'identity.made': ('browser', 'drive', 'vault', 'other'),
    'key.made': (), 'key.backup': ('file', 'drive', 'vault', 'other'), 'identity.switched': (), 'signout': (),
    # Issues__Send #1108 job steps, no value, at most once per page (cl-1.send.dev-ops, patch 0093, v0.2.78; the two
    # make-a-card steps come later with the cards on the home page)
    'pass-a-password.type': (), 'pass-a-password.failed': (), 'pass-a-password.stopped': (),
    'send-a-file.failed': (), 'send-a-file.stopped': (), 'make-a-card.write': (), 'make-a-card.hand-over': ()}
DETACHED = frozenset(DETACHED_VALUES)


def human_signs(rows):
    """Page loads (people's rows, by pv) that show a sign of a person: a trusted input (pointer, key, touch or wheel, from
    client v1.6.4), a read of 10 s or more, a scroll of a quarter or more, or a step. Crawlers that pass for people seldom do
    any of these. Counts only."""
    by = collections.defaultdict(set)
    for r in rows:
        k = by[r['pv']]
        if r.get('input') == 'yes': k.add('input')
        if r['type'] == 'read' and (r.get('visible_s') or 0) >= ENGAGED: k.add('read')
        if r['type'] == 'read' and (r.get('scroll') or 0) >= 0.25: k.add('scroll')
        if r['type'] == 'event': k.add('step')
        if r.get('input') in ('yes', 'no'): k.add('told')
    return {'page_loads': len(by), 'with_any_sign': sum(1 for k in by.values() if k - {'told'}),
            'with_input': sum(1 for k in by.values() if 'input' in k), 'input_known': sum(1 for k in by.values() if 'told' in k),
            'by_sign': dict(collections.Counter(s for k in by.values() for s in k if s != 'told').most_common())}


def is_detached(row):
    return row.get('type') == 'event' and row.get('name') in DETACHED


def row_class(r):
    """people, synthetic, or the agent a row declared: the same split as the report's people and automated."""
    a = r.get('agent')
    if a: return a if a in AGENTS else 'bot'
    return 'synthetic' if str(r.get('via') or '').startswith('synthetic') else 'people'


def route(row, now):
    """'row' for an ordinary note, 'count' for a DETACHED step whose hour is over, 'defer' for one of the current hour
    (now: the run's time, 'YYYY-MM-DDTHH:MMZ'). row['_at'] must be set."""
    if not is_detached(row): return 'row'
    return 'count' if row['_at'][:10] < now[:10] else 'defer'   # per DAY while visitors are few (security, 31 Dec): held until the UTC day is over


def alone_key(row):
    v = row.get('value') or ''
    ok = DETACHED_VALUES.get(row['name'], ())
    if v and v not in ok: v = 'other'                      # a value outside the fixed list is never kept as given
    if not ok: v = ''                                      # steps that take no value keep none
    return ('day', row['name'], v, row_class(row))        # one count per day: no hour is kept (security, 31 Dec)


def merge_alone(path, counter):
    """Add counts {(hour, name, value, class): n} to events/<day>.alone.json, written sorted, never a row."""
    have = collections.Counter()
    if os.path.exists(path):
        for x in json.load(open(path)): have[(x['hour'], x['name'], x['value'], x['class'])] += int(x['n'])
    have.update(counter)
    out = [{'hour': k[0], 'name': k[1], 'value': k[2], 'class': k[3], 'n': n} for k, n in sorted(have.items())]
    with open(path, 'w') as fh: fh.write(dumps(out))
    return out


def fold_days(path):
    """Fold an events/<day>.alone.json written per hour into one count per day (security, 31 Dec 2026). Idempotent."""
    if not os.path.exists(path): return False
    items = json.load(open(path))
    if all(x.get('hour') == 'day' for x in items): return False
    c = collections.Counter()
    for x in items: c[('day', x['name'], x['value'], x['class'])] += int(x['n'])
    with open(path, 'w') as fh: fh.write(dumps([{'hour': k[0], 'name': k[1], 'value': k[2], 'class': k[3], 'n': n} for k, n in sorted(c.items())]))
    return True


def alone_summary(items, prefix='file.'):
    """The day's detached steps for the report (file.* by default, or the others with prefix=None): people only by name and
    value, and what was automated, as one total."""
    people, auto = collections.defaultdict(collections.Counter), 0
    for x in items or []:
        if (prefix and not x['name'].startswith(prefix)) or (prefix is None and x['name'].startswith('file.')): continue
        if x['class'] == 'people': people[x['name']][x['value'] or '(none)'] += x['n']
        else: auto += x['n']
    return {'people': {k: dict(sorted(v.items())) for k, v in sorted(people.items())}, 'automated': auto}


def forget_rows(files, who):
    """Remove from the given <day>.jsonl files every row of a person: a row whose email or account is in `who`, every row
    with the visitor id of such a row, and every row with a visitor code in `who` given as is (16 hex). Returns
    (rows removed, the set of visitor codes forgotten). The files are rewritten in place."""
    vids = {x for x in who if RE_VID.match(x)}
    for fp in files:
        for line in open(fp):
            try: r = json.loads(line)
            except Exception: continue
            if (r.get('email') in who or r.get('account') in who) and r.get('vid'): vids.add(r['vid'])
    gone = 0
    for fp in files:
        keep = []
        for line in open(fp):
            try: r = json.loads(line)
            except Exception: continue
            if r.get('email') in who or r.get('account') in who or (r.get('vid') and r['vid'] in vids): gone += 1
            else: keep.append(line if line.endswith('\n') else line + '\n')
        open(fp, 'w').writelines(keep)
    return gone, vids


def code_hash(vid):
    """How a forgotten visitor code is remembered: a hash, so the list of forgotten codes holds no code."""
    return hashlib.sha256(('sg-obs-forgotten:' + vid).encode()).hexdigest()


def day_of(at):
    return at[:10]


# Retention (Dinis Cruz, 26 Dec 2026, "Keep 400 days"): raw rows (notes) are kept up to 400 days, then deleted; the daily
# totals (reports/days/<day>.json) stay. A note's age is counted in whole UTC days from the day it was received.
RETAIN_DAYS = 400
_DAY_FILE = re.compile(r'^(\d{4}-\d{2}-\d{2})\.jsonl$')


def retain_for(pub, cli=RETAIN_DAYS):
    """Days of raw rows to keep for a site, or None to keep them for as long as the site runs. site.json "retain": "forever"
    turns the deletion of raw rows off for that site only (newsroom.sgit.ai, Dinis Cruz 28 Dec 2026); anything else keeps the
    policy. Shared identities (the people vault) always keep the 400-day policy."""
    return None if pub.get('retain') == 'forever' else cli


_STAMP = re.compile(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$')


def kept_from(pub):
    """site.json "retain_kept_from": "YYYY-MM-DDTHH:MMZ" with "retain": "forever": notes received before that moment were
    sent under a notice that promised 400 days, so they keep that promise; later notes are kept (send.sgit.ai, 28 Dec 2026)."""
    v = pub.get('retain_kept_from')
    if v is None: return None
    if not isinstance(v, str) or not _STAMP.match(v): raise ValueError(f'site.json retain_kept_from {v!r} is not YYYY-MM-DDTHH:MMZ')
    return v


def prune_days(folder, today, retain=RETAIN_DAYS, before=None):
    """Delete <day>.jsonl files in folder more than `retain` days before `today` (YYYY-MM-DD). Returns the days changed.
    A file `retain` days old stays; `retain + 1` days old goes. Anything not named <day>.jsonl is left alone.
    With `before` (YYYY-MM-DDTHH:MMZ), only rows received before that moment go: older days are removed whole, the day of
    `before` keeps its rows from that moment on, and later days are not touched."""
    if retain < 1: raise ValueError('retain must be at least 1 day')
    if not os.path.isdir(folder): return []
    cutoff = (datetime.date.fromisoformat(today) - datetime.timedelta(days=retain)).isoformat()
    gone = []
    for fn in sorted(os.listdir(folder)):
        m = _DAY_FILE.match(fn)
        if not m or m.group(1) >= cutoff: continue
        day, p = m.group(1), os.path.join(folder, fn)
        if before is None or day < before[:10]:
            os.remove(p); gone.append(day)
        elif day == before[:10]:
            lines = open(p).readlines(); keep = []
            for line in lines:
                try: at = json.loads(line).get('_at') or ''
                except Exception: at = ''
                if at >= before: keep.append(line)
            if len(keep) != len(lines):
                if keep: open(p, 'w').writelines(keep)
                else: os.remove(p)
                gone.append(day)
    return gone


def dumps(obj):
    return json.dumps(obj, indent=1, ensure_ascii=False, sort_keys=False) + '\n'


# Limits in the drain (S5, cl-1.maestro 26 Dec 2026): the lanes' tokens are public, so anybody can write notes. Nothing is
# thrown away silently: what is dropped is counted by reason and day; burst rows are kept, marked, and counted apart.
LIMITS = {'flood_per_pageload': 30,      # a page load sends at most 4 views or reads and 20 steps (client cap): more is junk
          'burst_per_10min': 300,        # notes per 10 minutes, all lanes, before a window is marked burst (kept, apart)
          'max_rows_per_run': 20000,     # the rest stay pending for the next run
          'alert_lane_pending': 500,     # tell the site's conductor
          'alert_growth_factor': 5,      # pending more than this times the median of recent runs: tell the conductor
          'alert_maestro_lane_pending': 800}   # tell cl-1.maestro too


def limits(pub):
    out = dict(LIMITS)
    for k, v in (pub.get('limits') or {}).items():
        if k in out and isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0: out[k] = v
    return out


def _flood_class(r):
    """The class a dropped row declared: its agent (webdriver, bot, synthetic, ...), synthetic if its via says so, else people."""
    a = r.get('agent')
    if a: return a if a in AGENTS else 'bot'
    return 'synthetic' if str(r.get('via') or '').startswith('synthetic') else 'people'


def apply_limits(rows, lim):
    """Drop page loads with impossible volume (counted 'flood' by day); mark rows in a 10-minute window over the burst
    ceiling as burst (kept, apart from people). Returns (kept rows, {day: {reason: n}})."""
    by_pv = collections.Counter(r['pv'] for r in rows)
    dropped = collections.defaultdict(collections.Counter)
    kept = []
    for r in rows:
        if by_pv[r['pv']] > lim['flood_per_pageload']:
            d = dropped[r['_at'][:10]]; d['flood'] += 1                  # the total, as before
            d['flood:' + _flood_class(r)] += 1                            # and by class (send conductor, 28 Dec): counts only, no rows
        else: kept.append(r)
    win = collections.Counter(r['_at'][:15] for r in kept)        # 'YYYY-MM-DDTHH:M' = a 10-minute window
    for r in kept:
        if win[r['_at'][:15]] > lim['burst_per_10min']: r['burst'] = True
    return kept, {d: dict(c) for d, c in dropped.items()}


def step_alerts(rows, rules):
    """[(who, text)] for steps that should reach the site's conductor at once (site.json "alert_steps", e.g.
    {"code.missing": {"all": 5, "older": 3}}): people's rows of this run only; "all" counts the step, any other key
    counts the step with that value. Counts only, never a row."""
    out = []
    if not isinstance(rules, dict): return out
    ppl = [r for r in rows if r.get('type') == 'event' and row_class(r) == 'people']
    for name, lim in sorted(rules.items()):
        if not isinstance(lim, dict): continue
        mine = [r for r in ppl if r.get('name') == name]
        for key, n in sorted(lim.items()):
            if type(n) is not int or n < 1: continue          # True is not a limit
            got = len(mine) if key == 'all' else sum(1 for r in mine if r.get('value') == key)
            if got >= n: out.append(('conductor', f'{got} {name}' + ('' if key == 'all' else f' = {key}') + f' from people in this run (alert at {n})'))
    return out


def alerts(lanes_pending, recent_totals, lim, failed=False):
    """[(who, text)]: who is 'conductor' or 'maestro' (maestro also implies conductor)."""
    out, total = [], sum(lanes_pending.values())
    for lane, n in sorted(lanes_pending.items()):
        if n >= lim['alert_maestro_lane_pending']: out.append(('maestro', f'lane {lane} has {n} pending (the host refuses new notes at 1000)'))
        elif n >= lim['alert_lane_pending']: out.append(('conductor', f'lane {lane} has {n} pending'))
    past = sorted(x for x in recent_totals if x is not None)
    if past and total > max(50, lim['alert_growth_factor'] * past[len(past) // 2]):
        out.append(('conductor', f'{total} notes pending, over {lim["alert_growth_factor"]} times the usual {past[len(past) // 2]}'))
    if failed: out.append(('maestro', 'the drain failed'))
    return out
