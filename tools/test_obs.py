#!/usr/bin/env python3
"""Tests for obs_lib: python3 -I tools/test_obs.py"""
import os, sys
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import json, collections
import obs_lib as L

S = {'example.org'}
V = {'v': 1, 'type': 'view', 'site': 'example.org', 'path': '/a.html', 'pv': 'a1b2c3d4', 'ref': 'news.ycombinator.com', 'screen': 'phone'}
R = dict(V, type='read', visible_s=42, scroll=0.55, read=0.5, scrolled=0.6, sections={'read': ['intro', 'one', '<x>'], 'of': 5}, meter={'useful': 4, 'declined': 'clickbait', 'balance': 9})
fails = 0
def check(name, ok):
    global fails
    print(('ok   ' if ok else 'FAIL ') + name); fails += 0 if ok else 1

check('a view passes', L.clean(V, S) == V)
check('unknown keys are dropped', 'ip' not in L.clean(dict(V, ip='1.2.3.4', ua='x'), S))
check('another site is refused', L.clean(dict(V, site='evil.example'), S) is None)
check('a path with a query is refused', L.clean(dict(V, path='/a?email=x@y'), S) is None)
check('a path with markup is refused', L.clean(dict(V, path='/<script>'), S) is None)
check('a long page-load id is refused', L.clean(dict(V, pv='a1b2c3d4e5'), S) is None)
check('a referrer with a path is refused', L.clean(dict(V, ref='evil.example/x'), S) is None)
check('a read needs visible_s', L.clean(dict(R, visible_s='9'), S) is None)
r = L.clean(R, S)
check('a read keeps shares in 5% steps', r['scroll'] == 0.55 and r['read'] == 0.5)
check('bad section ids are dropped', r['sections'] == {'read': ['intro', 'one'], 'of': 5})
check('the meter keeps rating and reason only', r['meter'] == {'useful': 4, 'declined': 'clickbait'})
check('a share over 1 is dropped', 'scroll' not in L.clean(dict(R, scroll=3), S))
check('received() reads the file id', L.received('1797204735805_ab.enc') == '2026-12-13T23:32Z')
check('an event passes', L.clean(dict(V, type='event', name='quiz.finished', value='1-3s'), S) == dict(V, type='event', name='quiz.finished', value='1-3s'))
check('an event with free text is refused', L.clean(dict(V, type='event', name='quiz.finished', value='My knee hurts'), S) is None)
check('an event without a name is refused', L.clean(dict(V, type='event'), S) is None)
check('a country code passes', L.clean(dict(V, country='PT'), S)['country'] == 'PT')
check('a country that is not a code is dropped', 'country' not in L.clean(dict(V, country='Portugal'), S))
check('a visitor id passes', L.clean(dict(V, vid='0123456789abcdef'), S)['vid'] == '0123456789abcdef')
check('a visitor id that is not 16 hex is dropped', 'vid' not in L.clean(dict(V, vid='user@example.com'), S))
rows = []
for i in range(7):
    pv = f'{i:08x}'
    rows.append(dict(L.clean(dict(V, pv=pv), S), _at='2026-12-13T09:10Z'))
    rows.append(dict(L.clean(dict(R, pv=pv), S), _at='2026-12-13T09:11Z'))
rows.append(dict(rows[0]))                                   # a duplicate
rows.append(dict(L.clean(dict(V, pv='ffffffff', agent='googlebot', ref=''), S), _at='2026-12-13T10:00Z'))
rows.append(dict(L.clean(dict(V, pv='eeeeeeee', ref='rare.example'), S), _at='2026-12-13T10:00Z'))
rows += [dict(L.clean(dict(V, pv='dddddddd', path=f'/p{i}.html'), S), _at='2026-12-13T11:00Z') for i in range(3)]
rows += [dict(L.clean(dict(V, pv='cccccccc', type='event', name='quiz.started'), S), _at='2026-12-13T11:00Z'), dict(L.clean(dict(V, pv='cccccccc', type='event', name='drive.read', value='1-3s'), S), _at='2026-12-13T11:00Z')]
d = L.aggregate(rows, '2026-12-13', 'example.org')
check('views count people once per page load', d['totals']['views'] == 8 and d['totals']['reads'] == 7)
check('bots are apart, and a reused page-load id is automation', d['totals']['bots'] == {'reused-id': 3, 'googlebot': 1})
check('aggregate leaves its input rows unchanged', all('agent' not in r for r in rows if r['pv'] == 'dddddddd'))
check('rare referrers fold into other', d['sources']['other_sites'] == {'news.ycombinator.com': 7, 'other': 1})
check('reads of 10 s or more are counted', d['totals']['reads_10s'] == 7)
check('countries are counted, not folded', d['countries'] == {'unknown': 8})
dv = L.aggregate([dict(L.clean(dict(V, pv='0000000a', vid='aaaaaaaaaaaaaaaa'), S), _at='2026-12-14T09:00Z'), dict(L.clean(dict(V, pv='0000000b', vid='bbbbbbbbbbbbbbbb', path='/b.html'), S), _at='2026-12-14T09:00Z'), dict(L.clean(dict(V, pv='0000000c', vid='aaaaaaaaaaaaaaaa', path='/c.html'), S), _at='2026-12-14T10:00Z')], '2026-12-14', 'example.org', {'aaaaaaaaaaaaaaaa'})
check('visitors: unique, new and returning', dv['visitors'] == {'unique': 2, 'returning': 1, 'new': 1, 'views_without_id': 0})
check('no visitor id in the report', 'aaaaaaaaaaaaaaaa' not in json.dumps(dv) and 'aaaaaaaaaaaaaaaa' not in L.render([dv], 'example.org', 'now'))
check('usage events are counted', d['events'] == {'by_name': {'quiz.started': 1, 'drive.read': 1}, 'by_value': {'drive.read = 1-3s': 1}})
check('events do not count as views', d['totals']['views'] == 8)
check('sections read are counted', d['pages'][0]['sections_read'] == {'intro': 7, 'one': 7})
check('no page-load id in the report', 'a1b2c3d4' not in str(d) and '00000001' not in str(d))
h = L.render([d], 'example.org', '2026-12-13T12:00Z')
check('the report has no script', '<script' not in h.lower())
x = L.aggregate([], '2026-12-14', 'example.org')
check('an empty day renders', '<html' in L.render([x], 'example.org', 'now'))
# v1.5: journeys and the synthetic class
J = lambda pv, path, vid, ms, **k: dict(v=1, type='view', site='example.org', path=path, pv=pv, ref='', screen='desktop', vid=vid, _at='2026-12-17T10:00Z', _f=f'{ms}_x', **k)
rows = [J('00000011', '/', 'aaaaaaaaaaaaaaaa', 1000), J('00000012', '/b', 'aaaaaaaaaaaaaaaa', 61000), J('00000013', '/c', 'aaaaaaaaaaaaaaaa', 121000),
        J('00000014', '/', 'bbbbbbbbbbbbbbbb', 5000), J('00000015', '/b', 'bbbbbbbbbbbbbbbb', 5000 + 31 * 60000),
        J('00000016', '/', 'cccccccccccccccc', 9000, via='synthetic-walk'), J('00000017', '/b', 'cccccccccccccccc', 12000, via='synthetic-walk')]
d = L.aggregate(rows, '2026-12-17', 'example.org')
j = d['journeys']
check('journeys: a 30-minute gap splits a visit', j['visits'] == 3 and j['pages_per_visit'] == {'1': 2, '3': 1})
check('journeys: steps in order, ending in (left)', {'step': 2, 'from': '/b', 'to': '/c', 'visits': 1} in j['steps'] and {'step': 3, 'from': '/c', 'to': '(left)', 'visits': 1} in j['steps'])
check('journeys carry no visitor or page-load id', 'aaaaaaaaaaaaaaaa' not in str(d) and '00000011' not in str(d))
check('via=synthetic-* is classed synthetic, kept apart', d['totals']['bots'].get('synthetic') == 2 and d['totals']['views'] == 5)
check('automated visitors get their own journeys and pages', d['automated']['journeys']['visits'] == 1 and d['automated']['pages']['synthetic'] == {'/': 1, '/b': 1})
E = lambda pv, name, ms, **k: dict(v=1, type='event', site='example.org', path='/send/', pv=pv, ref='', screen='desktop', name=name, _at='2026-12-24T13:55Z', _f=f'{ms}_e', **k)
d2 = L.aggregate(rows + [E('00000021', 'secret.made', 1, via='synthetic-steps'), E('00000022', 'secret.made', 2, agent='webdriver'), E('00000023', 'file.sent', 3)], '2026-12-17', 'example.org')
check('automated events are counted apart, never in people\'s events', d2['events']['by_name'] == {'file.sent': 1} and d2['automated']['events'] == {'synthetic': {'secret.made': 1}, 'webdriver': {'secret.made': 1}})
check('the report shows automated events apart', 'Usage events by automated visitors' in L.render([d2], 'example.org', 'now'))
# v1.6.0: identity, only when the site turns it on
check('email and account are dropped when identity is off', 'email' not in L.clean(dict(V, email='a@b.co', account='u1'), S) and 'account' not in L.clean(dict(V, email='a@b.co', account='u1'), S))
check('email and account are kept when identity is on', L.clean(dict(V, email='A@B.co', account='u1'), S, identity=True).get('email') == 'a@b.co')
check('a bad email is dropped', 'email' not in L.clean(dict(V, email='<x>@y'), S, identity=True))
di = L.aggregate([dict(J('00000031', '/', None, 1), email='me@x.org')], '2026-12-17', 'example.org')
check('identified visitors are counted', di['identified'] == {'me@x.org': {'views': 1, 'reads': 0, 'events': 0}})
# v1.7.0: testers' names, synthetic users, and the people vault split
check('a tester name is kept when identity is on', L.clean(dict(V, person_name='Zoë O\'Neil'), S, identity=True).get('person_name') == "Zoë O'Neil")
check('a name with markup is dropped', 'person_name' not in L.clean(dict(V, person_name='<b>x</b>'), S, identity=True))
check('agent synthetic is accepted', L.clean(dict(V, agent='synthetic'), S).get('agent') == 'synthetic')
import obs_people as P
rs = [dict(V, _f='1_a', _at='2026-12-24T10:00Z', email='a@b.co', person_name='Al', vid='aaaaaaaaaaaaaaaa'), dict(V, _f='2_b', _at='2026-12-24T10:01Z')]
pr = P.split(rs)
check('identity leaves the rows for the people vault', 'email' not in rs[0] and 'person_name' not in rs[0] and pr == [{'_f': '1_a', '_at': '2026-12-24T10:00Z', 'vid': 'aaaaaaaaaaaaaaaa', 'email': 'a@b.co', 'person_name': 'Al'}])
# country_min: countries with few views folded into "other" (send.sgit.ai, security read round 56)
cr = [dict(J('000000%02d' % i, '/', None, i), country=('PT' if i < 6 else 'IS')) for i in range(7)]
check('countries under country_min are folded', L.aggregate(cr, '2026-12-17', 'example.org', country_min=5)['countries'] == {'PT': 6, 'other': 1})
check('countries are not folded by default', L.aggregate(cr, '2026-12-17', 'example.org')['countries'] == {'PT': 6, 'IS': 1})
# limits in the drain
lim = L.limits({'limits': {'flood_per_pageload': 3, 'burst_per_10min': 4}})
fl = [dict(J('0000aaaa', '/x', None, i), _at='2026-12-26T10:0%dZ' % (i % 10)) for i in range(4)] + [dict(J('0000bb01', '/y', None, 9), _at='2026-12-26T10:01Z')]
kept, dropped = L.apply_limits(fl, lim)
check('a page load with impossible volume is dropped and counted, by class', len(kept) == 1 and dropped == {'2026-12-26': {'flood': 4, 'flood:people': 4}})
fw = [dict(J('0000dddd', '/x', None, i), _at='2026-12-26T10:00Z', agent='webdriver', via=('synthetic-checks' if i % 2 else None)) for i in range(4)] + [dict(J('0000eeee', '/x', None, i), _at='2026-12-26T10:00Z', via='synthetic-x') for i in range(4)]
check('flood classes: agent first, then via synthetic', L.apply_limits(fw, lim)[1] == {'2026-12-26': {'flood': 8, 'flood:webdriver': 4, 'flood:synthetic': 4}})
bu = [dict(J('0000c%03d' % i, '/z', None, i), _at='2026-12-26T11:05Z') for i in range(5)]
kept, dropped = L.apply_limits(bu, lim)
check('a burst window is kept but marked', len(kept) == 5 and all(r.get('burst') for r in kept) and dropped == {})
check('burst rows are kept apart from people', L.aggregate(kept, '2026-12-26', 'example.org')['totals']['views'] == 0)
check('dropped counts reach the day report', L.aggregate([], '2026-12-26', 'example.org', dropped={'flood': 4})['dropped'] == {'flood': 4})
al = L.alerts({'1': 820, '2': 510, '3': 5}, [10, 12, 11], L.limits({}))
check('alerts: 800+ goes to maestro, 500+ and growth to the conductor', ('maestro', 'lane 1 has 820 pending (the host refuses new notes at 1000)') in al and any(w == 'conductor' and 'lane 2' in t for w, t in al) and any('times the usual' in t for w, t in al))
check('limits come from the site settings', L.limits({'limits': {'alert_lane_pending': 300}})['alert_lane_pending'] == 300 and L.limits({'limits': {'alert_lane_pending': -1}})['alert_lane_pending'] == 500)
check('received() refuses odd file ids', L.received('²_x') is None and L.received('9' * 30 + '_x') is None and L.received('1_x') is None and L.received('1798131198471_x') == '2026-12-24T16:53Z')
# v1.5.0: the site address (host)
check('a host is kept', L.clean(dict(V, host='test.mykneescore.com'), S).get('host') == 'test.mykneescore.com')
check('a host with a path is dropped', 'host' not in L.clean(dict(V, host='evil.example/x'), S))
hv = [dict(J('00000021', '/', 'dddddddddddddddd', 1000), host='a.example'), dict(J('00000022', '/', 'eeeeeeeeeeeeeeee', 2000), host='b.example'), J('00000023', '/', 'ffffffffffffffff', 3000)]
hd = L.aggregate(hv, '2026-12-23', 'example.org')['hosts']
check('the report splits views by host', hd['a.example']['views'] == 1 and hd['b.example']['views'] == 1 and hd['(not recorded)']['views'] == 1)
# retention (Dinis Cruz 26 Dec 2026, "Keep 400 days"): made-up old rows; day 401 goes, days 400 and 399 stay, totals stay
import tempfile, datetime as _dt
_td = tempfile.mkdtemp(); _ev = os.path.join(_td, 'events'); _days = os.path.join(_td, 'days'); os.makedirs(_ev); os.makedirs(_days)
_today = '2026-12-27'
def _ago(n): return (_dt.date.fromisoformat(_today) - _dt.timedelta(days=n)).isoformat()
for n in (401, 400, 399, 0):
    open(os.path.join(_ev, _ago(n) + '.jsonl'), 'w').write(json.dumps(dict(V, _f='x', _at=_ago(n) + 'T10:00Z')) + '\n')
    open(os.path.join(_days, _ago(n) + '.json'), 'w').write('{}')
open(os.path.join(_ev, 'README.md'), 'w').write('not a day file')
_gone = L.prune_days(_ev, _today)
check('retention is 400 days by policy', L.RETAIN_DAYS == 400)
check('retention: day 401 goes', _gone == [_ago(401)] and not os.path.exists(os.path.join(_ev, _ago(401) + '.jsonl')))
check('retention: days 400 and 399 stay', all(os.path.exists(os.path.join(_ev, _ago(n) + '.jsonl')) for n in (400, 399, 0)))
check('retention: other files stay', os.path.exists(os.path.join(_ev, 'README.md')))
check('retention: daily totals stay', L.prune_days(_days, _today) == [] and len(os.listdir(_days)) == 4)
check('retention: a second run removes nothing more', L.prune_days(_ev, _today) == [])
try: L.prune_days(_ev, _today, 0); check('retention: 0 days is refused', False)
except ValueError: check('retention: 0 days is refused', True)
import shutil as _sh; _sh.rmtree(_td)
check('retention: "forever" in site.json turns deletion off for that site only', L.retain_for({'retain': 'forever'}) is None and L.retain_for({}) == 400 and L.retain_for({'retain': 30}) == 400)
# "forever" from a moment (send.sgit.ai): notes received before it still go after 400 days, later ones stay
_td = tempfile.mkdtemp()
_cut = _ago(401)
for n in (402, 401, 400):
    open(os.path.join(_td, _ago(n) + '.jsonl'), 'w').write(''.join(json.dumps(dict(V, _f=str(h), _at=_ago(n) + 'T%02d:00Z' % h)) + '\n' for h in (9, 10, 11)))
_gone = L.prune_days(_td, _today, 400, before=_cut + 'T10:00Z')
_left = [json.loads(l)['_at'][11:16] for l in open(os.path.join(_td, _cut + '.jsonl'))]
check('kept_from: older days go whole', not os.path.exists(os.path.join(_td, _ago(402) + '.jsonl')))
check('kept_from: the day of the change keeps rows from that moment on', _left == ['10:00', '11:00'] and _gone == [_ago(402), _cut])
check('kept_from: rows within 400 days are not touched', len(open(os.path.join(_td, _ago(400) + '.jsonl')).readlines()) == 3)
check('kept_from: a second run removes nothing more', L.prune_days(_td, _today, 400, before=_cut + 'T10:00Z') == [])
check('kept_from: read from site.json and checked', L.kept_from({'retain_kept_from': '2026-12-28T12:00Z'}) == '2026-12-28T12:00Z' and L.kept_from({}) is None)
try: L.kept_from({'retain_kept_from': '28 Dec'}); check('kept_from: a bad value is refused', False)
except ValueError: check('kept_from: a bad value is refused', True)
_sh.rmtree(_td)
# #853 (cl-1.security.semgrep): file steps are never rows; only counts per hour, for hours that are over
_now = '2026-12-29T17:30Z'   # 16:10 on 28 Dec is a day that is over; 17:20 on 29 Dec is today
def _visit(vid, pvid, hh, mm):
    at = ('2026-12-28T%02d:%02dZ' if hh == 16 else '2026-12-29T%02d:%02dZ') % (hh, mm)
    base = dict(V, pv=pvid, vid=vid, _at=at)
    out = [dict(base, type='view', _f='%d_v%s' % (hh * 100 + mm, vid[:2]))]
    for n, v in (('file.sent', None), ('file.size', '4m'), ('file.type', 'pdf'), ('file.way', 'parts')):
        e = dict(V, type='event', name=n, pv='%08x' % (hash(n + vid) & 0xffffffff), ref='', _at=at, _f='%d_%s%s' % (hh * 100 + mm, n, vid[:2]))
        if v: e['value'] = v
        out.append(e)
    out.append(dict(base, type='read', visible_s=30, scroll=0.5, _f='%d_r%s' % (hh * 100 + mm, vid[:2])))
    return out
_rows, _cnt, _deferred = [], collections.Counter(), []
for r in _visit('aaaaaaaaaaaaaaaa', 'a1a1a1a1', 16, 10) + _visit('bbbbbbbbbbbbbbbb', 'b2b2b2b2', 17, 20):
    w = L.route(r, _now)
    if w == 'row': _rows.append(r)
    elif w == 'count': _cnt[L.alone_key(r)] += 1
    else: _deferred.append(r)
check('#853: no file step is kept as a row, so none sits next to a visitor id', not any(L.is_detached(r) for r in _rows) and all('vid' in r for r in _rows))
check('#853: the day that is over becomes counts per day only', _cnt == collections.Counter({('day', 'file.sent', '', 'people'): 1, ('day', 'file.size', '4m', 'people'): 1, ('day', 'file.type', 'pdf', 'people'): 1, ('day', 'file.way', 'parts', 'people'): 1}))
check('#853: file steps of the current day stay pending', len(_deferred) == 4 and all(r['_at'].startswith('2026-12-29') for r in _deferred))
_td = tempfile.mkdtemp(); _ap = os.path.join(_td, '2026-12-29.alone.json')
L.merge_alone(_ap, _cnt); _m = L.merge_alone(_ap, collections.Counter({('day', 'file.size', '4m', 'people'): 2, ('day', 'file.size', '4m', 'webdriver'): 1}))
check('#853: the counts file holds counts only, sorted, and adds up', all(set(x) == {'hour', 'name', 'value', 'class', 'n'} for x in _m) and _m == sorted(_m, key=lambda x: (x['hour'], x['name'], x['value'], x['class'])) and [x['n'] for x in _m if x['value'] == '4m' and x['class'] == 'people'] == [3])
_sum = L.aggregate([], '2026-12-29', 'example.org', alone=_m)['files']
check('#853: the report counts people apart from automated', _sum['people']['file.size'] == {'4m': 3} and _sum['automated'] == 1)
check('#853: the public page hides cells under 5', 'fewer than 5' in L.render([L.aggregate([], '2026-12-29', 'example.org', alone=_m)], 'example.org', 'x'))
check('#853: an automated agent stays apart', L.row_class({'agent': 'webdriver'}) == 'webdriver' and L.row_class({'via': 'synthetic-checks'}) == 'synthetic' and L.row_class({}) == 'people' and L.row_class({'agent': 'evil'}) == 'bot')
_sh.rmtree(_td)
# sign-in, identity and key steps (Dinis 29 Dec): counts per hour like the file steps; values only from fixed lists
check('identity steps are detached', all(L.is_detached({'type': 'event', 'name': n}) for n in ('signin.done', 'identity.made', 'key.made', 'key.backup', 'identity.switched', 'signout')))
check('a value outside the fixed list becomes other; steps without values keep none', L.alone_key({'_at': '2026-12-29T10:05Z', 'name': 'signin.done', 'value': 'myname'})[2] == 'other' and L.alone_key({'_at': '2026-12-29T10:05Z', 'name': 'key.made', 'value': 'x'})[2] == '')
_ia = [{'hour': '10', 'name': 'signin.done', 'value': 'google', 'class': 'people', 'n': 3}, {'hour': '10', 'name': 'file.sent', 'value': '', 'class': 'people', 'n': 2}, {'hour': '10', 'name': 'key.made', 'value': '', 'class': 'webdriver', 'n': 4}]
_ag = L.aggregate([], '2026-12-29', 'example.org', alone=_ia)
check('identity steps and file steps are reported apart', _ag['identity_steps']['people'] == {'signin.done': {'google': 3}} and _ag['identity_steps']['automated'] == 4 and _ag['files']['people'] == {'file.sent': {'(none)': 2}})
# signs of a person, per page load (client v1.6.4 input, and long reads, scrolls, steps)
_hs = [dict(J('0000a001', '/', None, 1), input='yes'), dict(J('0000a002', '/', None, 2), type='read', visible_s=12, scroll=0), dict(J('0000a003', '/', None, 3), type='read', visible_s=2, scroll=0.0, input='no'), J('0000a004', '/', None, 4)]
_sg = L.human_signs(_hs)
check('signs of a person are counted per page load', _sg['page_loads'] == 4 and _sg['with_any_sign'] == 2 and _sg['with_input'] == 1 and _sg['input_known'] == 2)
check('the input word is kept only as yes or no', L.clean(dict(V, input='yes'), S).get('input') == 'yes' and 'input' not in L.clean(dict(V, input='12,40'), S))
# forgetting a browser by its visitor code (riskmandate.ai, Dinis 30 Dec): every row of the code goes, others stay
_td = tempfile.mkdtemp(); _f1 = os.path.join(_td, '2026-12-30.jsonl'); _f2 = os.path.join(_td, '2026-12-31.jsonl')
open(_f1, 'w').write(json.dumps(dict(J('0000f001', '/', 'aaaaaaaaaaaaaaaa', 1))) + '\n' + json.dumps(dict(J('0000f002', '/', 'bbbbbbbbbbbbbbbb', 2))) + '\n')
open(_f2, 'w').write(json.dumps(dict(J('0000f003', '/x', 'aaaaaaaaaaaaaaaa', 3))) + '\n' + json.dumps(dict(J('0000f004', '/', None, 4))) + '\n')
_n, _v = L.forget_rows([_f1, _f2], {'aaaaaaaaaaaaaaaa'})
_left = [json.loads(l).get('vid') for f in (_f1, _f2) for l in open(f)]
check('forget by code: every row of that code goes, on every day', _n == 2 and 'aaaaaaaaaaaaaaaa' not in _left and _left == ['bbbbbbbbbbbbbbbb', None])
check('forget by code: a value that is not 16 hex is not taken as a code', L.forget_rows([_f1], {'aaaa'})[0] == 0)
check('forget by code: the list keeps a hash, never the code', L.code_hash('aaaaaaaaaaaaaaaa') != 'aaaaaaaaaaaaaaaa' and 'aaaaaaaaaaaaaaaa' not in L.code_hash('aaaaaaaaaaaaaaaa'))
_sh.rmtree(_td)
# step alerts (code.missing, Issues__Send #528): people only, this run, from site.json
_sr = [dict(J('0000c%03d' % i, '/', None, i), type='event', name='code.missing', value=('older' if i < 3 else 'current')) for i in range(5)] + [dict(J('0000d001', '/', None, 9), type='event', name='code.missing', value='older', agent='webdriver')]
_sa = L.step_alerts(_sr, {'code.missing': {'all': 5, 'older': 3}})
check('step alerts: all and a value, people only', _sa == [('conductor', '5 code.missing from people in this run (alert at 5)'), ('conductor', '3 code.missing = older from people in this run (alert at 3)')])
check('step alerts: under the limit, or no rules, nothing', L.step_alerts(_sr[:2], {'code.missing': {'all': 5, 'older': 3}}) == [] and L.step_alerts(_sr, None) == [])
check('file.chosen is detached and keeps no value (Issues__Send #1108)', L.is_detached({'type': 'event', 'name': 'file.chosen'}) and L.alone_key({'_at': '2026-12-31T16:05Z', 'name': 'file.chosen', 'value': 'x'})[2] == '')
_fp = os.path.join(tempfile.mkdtemp(), 'x.alone.json'); open(_fp, 'w').write(json.dumps([{'hour': '10', 'name': 'file.sent', 'value': '', 'class': 'people', 'n': 2}, {'hour': '22', 'name': 'file.sent', 'value': '', 'class': 'people', 'n': 1}, {'hour': '22', 'name': 'file.way', 'value': 'drive', 'class': 'webdriver', 'n': 1}]))
check('fold_days: hours become one count per day, and a second fold changes nothing', L.fold_days(_fp) and json.load(open(_fp)) == [{'hour': 'day', 'name': 'file.sent', 'value': '', 'class': 'people', 'n': 3}, {'hour': 'day', 'name': 'file.way', 'value': 'drive', 'class': 'webdriver', 'n': 1}] and not L.fold_days(_fp))
_js = ('pass-a-password.type', 'pass-a-password.failed', 'pass-a-password.stopped', 'send-a-file.failed', 'send-a-file.stopped', 'make-a-card.write', 'make-a-card.hand-over')
check('#1108 job steps are detached, per day, keep no value', all(L.is_detached({'type': 'event', 'name': n}) and L.alone_key({'_at': '2026-12-31T17:00Z', 'name': n, 'value': 'why'}) == ('day', n, '', 'people') for n in _js) and L.route({'type': 'event', 'name': 'send-a-file.failed', '_at': '2026-12-31T17:00Z'}, '2026-12-31T18:00Z') == 'defer')
print('all passed' if not fails else f'{fails} failed'); sys.exit(1 if fails else 0)
