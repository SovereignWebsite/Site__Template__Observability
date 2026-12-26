"""obs_campaign.py: totals for a campaign, from a site's cleaned rows (data vault events/<day>.jsonl). Read only.

Made 26 Dec 2026 by cl-1.observability@dinis for cl-1.send.conductor (Dinis's LinkedIn post of 26 Dec, about 17:55Z).
Counts people only: no declared agent, no burst, no ?via=synthetic-..., and no visitor id that ever arrived with a
synthetic tag (so the pages a synthetic check opened after its tagged one are left out too). Totals only.

  python3 tools/obs_campaign.py sites/send.sgit.ai --since 2026-12-26T17:55Z --pages /open/ /secret/ /tools/cards/ \
      --refs linkedin lnkd.in --via linkedin-cards
"""
import argparse, collections, glob, json, os


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('site_dir'); ap.add_argument('--work', default=os.path.expanduser('~/.sg-send/obs/work'))
    ap.add_argument('--since', required=True, help='ISO minute; the day of --since is split into before (baseline) and after')
    ap.add_argument('--pages', nargs='+', default=[]); ap.add_argument('--refs', nargs='+', default=[]); ap.add_argument('--via', nargs='+', default=[])
    o = ap.parse_args()
    site = json.load(open(os.path.join(o.site_dir, 'site.json')))['site']
    files = sorted(f for f in glob.glob(os.path.join(o.work, site, 'data', 'events', '*.jsonl')) if os.path.basename(f)[:10] >= o.since[:10])
    rows = [json.loads(l) for f in files for l in open(f) if l.strip()]
    synth_vids = {r['vid'] for r in rows if r.get('vid') and str(r.get('via', '')).startswith('synthetic')}
    people = [r for r in rows if 'agent' not in r and not r.get('burst') and not str(r.get('via', '')).startswith('synthetic') and r.get('vid') not in synth_vids]
    def bucket(r): return r['_at'][:10] + (' after' if r['_at'] >= o.since else ' before') if r['_at'][:10] == o.since[:10] else r['_at'][:10]
    out = collections.defaultdict(collections.Counter)
    for r in people:
        b = out[bucket(r)]
        if r['type'] == 'view':
            b['views'] += 1
            for p in o.pages:
                if r['path'] == p: b['views ' + p] += 1
            if any(x in str(r.get('ref', '')) for x in o.refs): b['from ' + '/'.join(o.refs)] += 1
            if r.get('via') in o.via: b['via ' + r['via']] += 1
        elif r['type'] == 'event': b['step ' + r.get('name', '')] += 1
    vids = collections.defaultdict(set)
    for r in people:
        if r['type'] == 'view' and r.get('vid'): vids[bucket(r)].add(r['vid'])
    print(f'obs_campaign {site}: people only (synthetic visitor ids left out: {len(synth_vids)}); since {o.since}')
    for k in sorted(out):
        c = {x: n for x, n in out[k].items() if not x.startswith('_')}
        print(f'  {k}: visitors {len(vids[k])}; ' + '; '.join(f'{x} {n}' for x, n in sorted(c.items())))


if __name__ == '__main__':
    main()
