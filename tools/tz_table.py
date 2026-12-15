#!/usr/bin/env python3
"""Print the time-zone-to-country table that sg-obs v1.2.0 embeds, from the IANA time zone database on this machine:
zone.tab (each zone's country) and the link lines of tzdata.zi (aliases such as Asia/Calcutta). Format:
CC:Zone,Zone|CC:Zone,...   Usage: python3 -I tools/tz_table.py [/usr/share/zoneinfo]"""
import sys
d = sys.argv[1] if len(sys.argv) > 1 else '/usr/share/zoneinfo'
m = {}
for l in open(f'{d}/zone.tab'):
    if l.startswith('#') or not l.strip(): continue
    cc, _, tz = l.split('\t')[:3]; m[tz.strip()] = cc
for l in open(f'{d}/tzdata.zi'):
    p = l.split()
    if p and p[0] == 'L' and len(p) == 3 and p[1] in m and p[2] not in m: m[p[2]] = m[p[1]]
by = {}
for tz, cc in sorted(m.items()): by.setdefault(cc, []).append(tz)
print('|'.join(cc + ':' + ','.join(v) for cc, v in sorted(by.items())))
