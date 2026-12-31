#!/usr/bin/env python3
"""sg-obs drain and daily report, for one site. Run by the template repository's GitHub Action (or by hand):

    OBS_CREDS='{"<site>": {...}}' python3 -I tools/obs_drain.py sites/<site>

1. clone (or pull) the site's private data vault and its report vault, from the keys in OBS_CREDS (never on disk in a
   repository; on a runner they live only in the job's environment);
2. list every pending record on the site's append lanes (enum key), fetch them, open each with the drain key that is
   kept inside the data vault (identity/private/), and keep only what obs_lib.clean accepts;
3. add the clean rows to the data vault by day (events/<day>.jsonl), commit and push, and only then mark the records
   processed on the lanes, so a failed push loses nothing;
4. rebuild the report for every day touched (days/<day>.json, rebuilt from the rows each time, never added to) and the
   report vault's index.html, commit and push;
5. drop raw rows older than --retain days from the data vault (the daily reports stay).
Prints counts only: never a key, a token or a row.
"""
import argparse, collections, base64, datetime, json, os, subprocess, sys, urllib.error, urllib.request

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import obs_lib, obs_people  # noqa: E402


def post(host, vault_id, op, body, enum_key):
    req = urllib.request.Request(f'{host}/api/vault/append/{op}/{vault_id}', data=json.dumps(body).encode(), method='POST',
                                 headers={'Content-Type': 'application/json', 'x-sgraph-vault-enum-key': enum_key})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read() or b'{}')


def sgit(cwd, *a, token=None, stdin=None):
    """Run sgit. Never puts a vault key or token on the command line (the process list shows argv): a key goes in on
    standard input ('-'), and the token is saved in the clone (.sg_vault/local/token, mode 600) for sgit to read."""
    env = {k: v for k, v in os.environ.items() if k in SGIT_ENV}   # never hand OBS_CREDS or other secrets to a child
    r = subprocess.run(['sgit', *a], cwd=cwd, capture_output=True, text=True, input=stdin, env=env)
    if r.returncode: raise SystemExit(f'obs_drain: sgit {a[0]} failed (exit {r.returncode})')   # never echo its output: it can hold a key
    return r.stdout + r.stderr


SGIT_ENV = {'PATH', 'HOME', 'LANG', 'LC_ALL', 'TMPDIR', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'https_proxy', 'http_proxy', 'no_proxy',
            'SSL_CERT_FILE', 'REQUESTS_CA_BUNDLE', 'CURL_CA_BUNDLE', 'NODE_EXTRA_CA_CERTS'}


def save_token(d, token):
    if token:
        if not os.path.isdir(os.path.join(d, '.sg_vault')): raise SystemExit('obs_drain: cannot save the access token: ' + os.path.basename(d) + ' is not a vault clone')
        from sgit_ai.cli.CLI__Token_Store import CLI__Token_Store
        CLI__Token_Store().save_token(token, d)


def drop_token(d):
    """Remove the saved token after a push (it is needed only to write)."""
    for p in (os.path.join(d, '.sg_vault', 'local', 'token'), os.path.join(d, '.sg_vault', 'token')):
        if os.path.exists(p): os.remove(p)


def ensure(d, vault_key, host, token):
    if os.path.isdir(os.path.join(d, '.sg_vault')):
        sgit(d, 'pull'); return
    os.makedirs(os.path.dirname(d), exist_ok=True)
    sgit(os.path.dirname(d), 'clone', '-', d, '--base-url', host, stdin=vault_key + '\n')


def commit_push(d, msg, token):
    out = sgit(d, 'commit', msg)
    if any(w in out.lower() for w in ('nothing to commit', 'no changes')): return False
    save_token(d, token)
    try: sgit(d, 'push')
    finally: drop_token(d)
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('site_dir', help='sites/<site>, holding site.json (the public config)')
    ap.add_argument('--work', default=os.path.expanduser('~/.sg-send/obs/work'))
    ap.add_argument('--retain', type=int, default=obs_lib.RETAIN_DAYS, help='days of raw rows to keep (data and people vaults); the policy is 400, set by Dinis Cruz 26 Dec 2026')
    ap.add_argument('--dry', action='store_true', help='list and count only; change nothing')
    ap.add_argument('--forget', action='append', default=[], metavar='EMAIL_OR_ACCOUNT', help='v1.6: remove every row of a person who shared this email or account id (and rows with the same visitor id), or every row of a visitor code given as is (16 hex), then rebuild every day (repeatable)')
    ap.add_argument('--all-days', action='store_true', help='rebuild every day\'s report, not only the days this run touched (after a report change)')
    o = ap.parse_args()
    pub = json.load(open(os.path.join(o.site_dir, 'site.json')))
    retain_days = obs_lib.retain_for(pub, o.retain)       # None: this site keeps its raw rows (site.json "retain": "forever")
    if 'retain' in pub and pub['retain'] != 'forever': print(f'obs_drain: {pub.get("site")}: site.json retain {pub["retain"]!r} is not understood; keeping the {o.retain}-day policy')
    site = pub['site']
    allc = json.loads(os.environ['OBS_CREDS']) if os.environ.get('OBS_CREDS') else json.load(open(os.path.expanduser(f'~/.sg-send/obs/{site}/creds.json')))
    c = allc[site] if site in allc else allc if allc.get('site') == site else None
    if c is None:
        print(f'obs_drain {site}: no credentials for this site; skipped'); return
    host, token = c['host'], os.environ.get('SG_SEND_ACCESS_TOKEN')
    vid = c['data_vault_key'].split(':')[-1]
    if vid != pub['vault_id']: raise SystemExit('obs_drain: the data vault key does not match site.json vault_id')
    t0 = datetime.datetime.now(datetime.timezone.utc)
    stamp = t0.strftime('%Y-%m-%dT%H:%MZ')

    entries, after = [], None
    while True:
        r = post(host, vid, 'list', {'include_content': False, 'limit': 200, **({'after_file_id': after} if after else {})}, c['enum_key'])
        page = r.get('entries', []); entries += page
        if not r.get('truncated') or not page: break
        after = page[-1]['file_id']
    by_lane = {}
    for e in entries: by_lane.setdefault(e['inbox'], []).append(e['file_id'])
    lanes = collections.Counter()
    for t, ids in by_lane.items(): lanes[str(c['tokens'].index(t) + 1) if t in c['tokens'] else '?'] += len(ids)   # unknown lanes add up
    lanes = dict(lanes)
    print(f'obs_drain {site} {stamp}: {len(entries)} pending ' + json.dumps(lanes))
    full = [k for k, n in lanes.items() if n >= 800]
    if full: print(f'obs_drain: WARNING lanes near full (1000 is the limit): {full}')
    if o.dry: return

    data, rep = os.path.join(o.work, site, 'data'), os.path.join(o.work, site, 'reports')
    ensure(data, c['data_vault_key'], host, token); ensure(rep, c['report_vault_key'], host, token)
    from sgit_ai.crypto.PKI__Crypto import PKI__Crypto
    pki = PKI__Crypto()
    key = pki.import_private_key_pem(open(os.path.join(data, 'identity', 'private', 'private_key.pem')).read())
    sites, hosts = {site}, set(pub.get('hosts') or [])
    rows, done, bad, rejected = [], {}, 0, 0
    lim = obs_lib.limits(pub)
    drops = collections.defaultdict(collections.Counter)   # limits: {day: {reason: n}}, nothing dropped silently

    alone = collections.defaultdict(collections.Counter)  # #853: {day: {(hour, name, value, class): n}}
    forgot_p = os.path.join(data, 'drops', 'forgotten.json')   # hashes of visitor codes a person asked us to forget
    forgotten_codes = set(json.load(open(forgot_p))) if os.path.exists(forgot_p) else set()

    def take(f):                                        # open, check and keep one lane record (from the lanes or inbox/)
        nonlocal bad, rejected
        try:
            ev = json.loads(pki.hybrid_decrypt(key, base64.b64decode(f['content']).decode())['plaintext'])
        except Exception:
            bad += 1; drops[(obs_lib.received(f['file_id']) or stamp)[:10]]['undecryptable'] += 1; return
        row = obs_lib.clean(ev, sites, identity=pub.get('identity') in ('opt-in', 'default-on'))
        at = obs_lib.received(f['file_id'])
        if row is None or at is None: rejected += 1; drops[(at or stamp)[:10]]['rejected'] += 1; return
        if 'host' in row and row['host'] not in hosts: row['host'] = '(other)'   # OV15-R2: lanes are public; keep only this site's configured hosts
        row['_at'], row['_f'] = at, f['file_id']
        way = obs_lib.route(row, stamp)                  # #853: file steps become counts per hour, never rows
        if way == 'defer': return False                  # their hour is not over: the note stays pending
        if way == 'count':
            alone[row['_at'][:10]][obs_lib.alone_key(row)] += 1
            if 'vid' in row: drops[row['_at'][:10]]['detached-with-id'] += 1   # sent with event(), not alone(): counted, the id never kept
            return True
        if row.get('vid') and obs_lib.code_hash(row['vid']) in forgotten_codes: drops[row['_at'][:10]]['forgotten'] += 1; return True   # a forgotten code's late note: counted, never kept
        rows.append(row)
        return True

    # v1.5: records a browser drained (report app, "Drain now") wait in the data vault's inbox/, still sealed. They are
    # opened and checked here exactly as the lanes' records, then the inbox files are removed in the same commit.
    # v1.6: the report app inside SG/App drains through the host and parks its records in the REPORT vault's inbox/ (the app
    # can write only to the vault it runs in); both inboxes are folded the same way.
    inbox_files, from_inbox = [], 0
    for inbox_dir in (os.path.join(data, 'inbox'), os.path.join(rep, 'inbox')):
        if not os.path.isdir(inbox_dir): continue
        for fn in sorted(os.listdir(inbox_dir)):
            if not fn.endswith('.jsonl'): continue
            later = []                                   # #853: file steps of the current hour wait here, still sealed
            for line in open(os.path.join(inbox_dir, fn)):
                try: f = json.loads(line)
                except Exception: continue
                if isinstance(f, dict) and isinstance(f.get('file_id'), str) and isinstance(f.get('content'), str):
                    if take(f) is False: later.append(line if line.endswith('\n') else line + '\n')
                    else: from_inbox += 1
            inbox_files.append((os.path.join(inbox_dir, fn), later))
    capped = False
    for inbox, ids in by_lane.items():
        for i in range(0, len(ids), 25):
            if len(rows) >= lim['max_rows_per_run']: capped = True; break   # limits: the rest stay pending for the next run
            for f in post(host, vid, 'fetch', {'inbox': inbox, 'file_ids': ids[i:i + 25]}, c['enum_key']).get('files', []):
                if take(f) is not False: done.setdefault(inbox, []).append(f['file_id'])   # deferred ones stay pending
    rows, flood = obs_lib.apply_limits(rows, lim)
    for day, cnt in flood.items(): drops[day].update(cnt)
    dr_dir = os.path.join(data, 'drops'); os.makedirs(dr_dir, exist_ok=True)
    for day, cnt in drops.items():
        p_ = os.path.join(dr_dir, f'{day}.json'); have = collections.Counter(json.load(open(p_)) if os.path.exists(p_) else {})
        have.update(cnt); open(p_, 'w').write(json.dumps(dict(have), sort_keys=True) + '\n')
    runs_p = os.path.join(dr_dir, 'runs.jsonl')
    recent = [x for x in (json.loads(l).get('pending') for l in open(runs_p)) if isinstance(x, int)][-42:] if os.path.exists(runs_p) else []   # mark_failed lines have none
    _lines = open(runs_p).read().splitlines() if os.path.exists(runs_p) else []
    keep = [l for l in _lines if '"mark_failed"' in l] + [l for l in _lines if '"mark_failed"' not in l][-41:]   # the last 42 runs (7 days); a mark_failed note stays as long as its counts
    open(runs_p, 'w').write('\n'.join(keep + [json.dumps({'at': stamp, 'pending': len(entries), 'lanes': lanes, 'capped': capped})]) + '\n')
    for who, text in obs_lib.alerts(lanes, recent, lim) + obs_lib.step_alerts(rows, pub.get('alert_steps')):
        print(f'obs_drain: ALERT {who}: {site}: {text}')

    # v1.7.0: shared names, emails and account ids never stay in the data vault (whose history cannot be rebuilt): they move
    # to the small people vault (tools/obs_people.py), keyed by the row's file id, which a removal can rebuild fresh.
    people_recs = obs_people.split(rows)
    if people_recs or c.get('people_vault_key'):
        pdir = obs_people.ensure(o.work, site, c, host, token)
        obs_people.append(pdir, people_recs)
        p_pruned = obs_lib.prune_days(os.path.join(pdir, 'people'), t0.strftime('%Y-%m-%d'), o.retain)   # shared identities: always the 400-day policy, also where rows are kept
        commit_push(pdir, f'drain {stamp}: {len(people_recs)} shared identity record(s)' + (f', {len(p_pruned)} day(s) past retention removed' if p_pruned else ''), token)
        if not os.path.exists(os.path.join(rep, 'people.link.json')): obs_people.link_into_report(rep, c['people_vault_key'])
    touched = set(alone)
    ev_dir = os.path.join(data, 'events'); os.makedirs(ev_dir, exist_ok=True)
    for day in sorted({obs_lib.day_of(r['_at']) for r in rows}):
        p = os.path.join(ev_dir, f'{day}.jsonl')
        have = set()
        if os.path.exists(p):
            for line in open(p):
                try: have.add(json.loads(line)['_f'])
                except Exception: pass
        with open(p, 'a') as fh:
            for r in rows:
                if obs_lib.day_of(r['_at']) == day and r['_f'] not in have: fh.write(json.dumps(r, ensure_ascii=False) + '\n')
        touched.add(day)
    forgotten = 0
    if o.forget:                                        # v1.6: a person asked for their past to be removed
        who = {str(x).strip().lower() for x in o.forget} | {str(x).strip() for x in o.forget}
        forgotten, fvids = obs_lib.forget_rows([os.path.join(ev_dir, fn) for fn in os.listdir(ev_dir) if fn.endswith('.jsonl')], who)
        known = set(json.load(open(forgot_p))) if os.path.exists(forgot_p) else set()
        with open(forgot_p, 'w') as fh: fh.write(json.dumps(sorted(known | {obs_lib.code_hash(v) for v in fvids})) + '\n')
        o.all_days = True
    before = obs_lib.kept_from(pub)                         # "forever" from a moment: notes before it keep the 400-day promise
    if retain_days: pruned = obs_lib.prune_days(ev_dir, t0.strftime('%Y-%m-%d'), retain_days)
    elif before: pruned = obs_lib.prune_days(ev_dir, t0.strftime('%Y-%m-%d'), o.retain, before=before)
    else: pruned = []
    for fp, later in inbox_files:                       # folded in: removed in the same commit as the rows
        if later: open(fp, 'w').writelines(later)       # #853: only file steps of the current hour stay, still sealed
        else: os.remove(fp)
    for fn in sorted(os.listdir(ev_dir)):               # per day since 31 Dec 2026: fold any file still per hour
        if fn.endswith('.alone.json'): obs_lib.fold_days(os.path.join(ev_dir, fn))
    for day, cnt in alone.items():                      # #853: counts per day, in a file of their own, never rows
        obs_lib.merge_alone(os.path.join(ev_dir, f'{day}.alone.json'), cnt)
    commit_push(data, f'drain {stamp}: {len(rows)} row(s), {bad} undecryptable, {rejected} rejected' + (f', {from_inbox} from inbox/' if inbox_files else '') + (f', {forgotten} forgotten on request' if o.forget else '') + (f', {len(pruned)} day(s) past retention removed' if pruned else ''), token)
    for inbox, ids in done.items():                     # only after the push
        try:
            for i in range(0, len(ids), 25): post(host, vid, 'mark-processed', {'inbox': inbox, 'file_ids': ids[i:i + 25]}, c['enum_key'])
        except Exception as e:                          # #853: file steps keep no id, so a note left unmarked is counted again
            high = {d: sum(cnt.values()) for d, cnt in alone.items()}
            with open(runs_p, 'a') as fh: fh.write(json.dumps({'at': stamp, 'mark_failed': True, 'counts_may_be_high_by': high}) + '\n')
            print(f'obs_drain: ALERT conductor: {site}: marking notes done failed after the push ({type(e).__name__}); file counts of {sorted(high)} may be high by up to {high}')
            try: commit_push(data, f'drain {stamp}: marking failed; file counts may be high', token)   # at once, not at the next run
            except SystemExit: print(f'obs_drain: ALERT conductor: {site}: could not push the mark_failed note')
            break

    today = t0.strftime('%Y-%m-%d')
    touched |= {today, (t0 - datetime.timedelta(days=1)).strftime('%Y-%m-%d')}
    if o.all_days: touched |= {fn[:10] for fn in os.listdir(ev_dir) if fn.endswith('.jsonl')}
    days_dir = os.path.join(rep, 'days'); os.makedirs(days_dir, exist_ok=True)
    def vids_before(day):                               # v1.3.0: visitor ids seen on earlier days, for returning visitors
        out = set()
        for fn in os.listdir(ev_dir):
            if fn.endswith('.jsonl') and fn[:10] < day:
                for l in open(os.path.join(ev_dir, fn)):
                    if '"vid"' in l:
                        try: out.add(json.loads(l)['vid'])
                        except Exception: pass
        return out
    for day in sorted(touched):
        p = os.path.join(ev_dir, f'{day}.jsonl')
        day_rows = [json.loads(l) for l in open(p)] if os.path.exists(p) else []
        if not day_rows and not os.path.exists(os.path.join(days_dir, f'{day}.json')) and not os.path.exists(os.path.join(ev_dir, f'{day}.alone.json')) and day != today: continue
        with open(os.path.join(days_dir, f'{day}.json'), 'w') as fh: fh.write(obs_lib.dumps(obs_lib.aggregate(day_rows, day, site, vids_before(day), int(pub.get('country_min') or 0), json.load(open(os.path.join(dr_dir, f'{day}.json'))) if os.path.exists(os.path.join(dr_dir, f'{day}.json')) else None, json.load(open(os.path.join(ev_dir, f'{day}.alone.json'))) if os.path.exists(os.path.join(ev_dir, f'{day}.alone.json')) else None)))
    days = [json.load(open(os.path.join(days_dir, f))) for f in sorted(os.listdir(days_dir)) if f.endswith('.json')]
    with open(os.path.join(rep, 'index.html'), 'w') as fh: fh.write(obs_lib.render(days, site, stamp))
    with open(os.path.join(rep, 'latest.json'), 'w') as fh:
        fh.write(obs_lib.dumps({'site': site, 'built': stamp, 'days': [{'day': d['day'], **{k: d['totals'][k] for k in ('views', 'reads', 'page_loads')}} for d in days[-60:]]}))
    commit_push(rep, f'report {stamp}', token)
    print(f'obs_drain {site}: {len(rows)} row(s) kept, {bad} undecryptable, {rejected} rejected' + (f', {from_inbox} from inbox/ ({len(inbox_files)} file(s))' if inbox_files else '') + f'; reports for {len(touched)} day(s); '
          f'{round((datetime.datetime.now(datetime.timezone.utc) - t0).total_seconds(), 1)} s')


if __name__ == '__main__':
    try:
        main()
    except BaseException as e:                         # limits: a failed drain is told to cl-1.maestro as well
        if not (isinstance(e, SystemExit) and e.code in (0, None)): print(f'obs_drain: ALERT maestro: the drain failed ({type(e).__name__})')
        raise
