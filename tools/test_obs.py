#!/usr/bin/env python3
"""Tests for obs_lib: python3 -I tools/test_obs.py"""
import os, sys
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import json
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
# #853: file steps are detached: no vid, country, referrer or identity; the hour only; a hash for the file id
_d = L.detach(dict(V, type='event', name='file.size', value='4m', vid='aaaaaaaaaaaaaaaa', country='PT', ref='www.linkedin.com', email='a@b.co', _at='2026-12-29T16:47Z', _f='1798562820123_abc'))
check('detach: nothing that joins a file step to a visit', not any(k in _d for k in ('vid', 'country', 'email')) and _d['ref'] == '' and _d['_at'] == '2026-12-29T16:00Z' and _d['_f'].startswith('h') and '1798562820123' not in _d['_f'])
check('detach: the same file id gives the same hash (duplicates still skipped)', L.detach(dict(V, type='event', name='file.way', _f='1_x', _at='2026-12-29T16:47Z'))['_f'] == L.detach(dict(V, type='event', name='file.way', _f='1_x', _at='2026-12-29T16:47Z'))['_f'])
check('detach: other steps are untouched', L.detach(dict(V, type='event', name='secret.read', vid='aaaaaaaaaaaaaaaa', _at='2026-12-29T16:47Z', _f='1_x'))['_at'] == '2026-12-29T16:47Z')
print('all passed' if not fails else f'{fails} failed'); sys.exit(1 if fails else 0)
