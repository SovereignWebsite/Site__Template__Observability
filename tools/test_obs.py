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
print('all passed' if not fails else f'{fails} failed'); sys.exit(1 if fails else 0)
