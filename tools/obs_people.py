"""obs_people.py: the small private vault for who is who (sg-obs v1.7.0, cl-1.observability@dinis, 24 Dec 2026).

Why: people who choose to share their name, email or account id (testers: friends, our own agents and synthetic users,
Dinis Cruz 24 Dec 2026) must be removable, history included. The data vault cannot be swapped for a fresh one (the site's
lanes are bound to its id), so the drain strips those fields from every row and keeps them here only, keyed by the row's
file id (_f). This vault is bound to nothing, so a removal can rebuild it fresh and hard-delete the old one.

Layout: people/<day>.jsonl, one line per shared note: {"_f", "_at", "vid"?, "email"?, "account"?, "person_name"?}.
Key: creds.json "people_vault_key" (never in a repository). Linked read-only into the report vault as people/ so the
report app's Explore can show who is who, in the browser only.

Usage:
  python3 tools/obs_people.py forget sites/<site> <email|account|name> [...]   remove a person, history included
"""
import argparse, base64, datetime, hashlib, json, os, re, shutil, subprocess, sys, tempfile, urllib.request

IDF = ('email', 'account', 'person_name')


def sgit(cwd, *a, token=None, stdin=None):
    """As obs_drain.sgit: no key or token on the command line."""
    env = {k: v for k, v in os.environ.items() if k in SGIT_ENV}   # never hand OBS_CREDS or other secrets to a child
    r = subprocess.run(['sgit', *a], cwd=cwd, capture_output=True, text=True, input=stdin, env=env)
    if r.returncode: raise SystemExit(f'obs_people: sgit {a[0]} failed (exit {r.returncode})')   # never echo: it can hold a key
    return r.stdout + r.stderr


SGIT_ENV = {'PATH', 'HOME', 'LANG', 'LC_ALL', 'TMPDIR', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'https_proxy', 'http_proxy', 'no_proxy',
            'SSL_CERT_FILE', 'REQUESTS_CA_BUNDLE', 'CURL_CA_BUNDLE', 'NODE_EXTRA_CA_CERTS'}


def save_token(d, token):
    if token:
        if not os.path.isdir(os.path.join(d, '.sg_vault')): raise SystemExit('obs_people: cannot save the access token: ' + os.path.basename(d) + ' is not a vault clone')
        from sgit_ai.cli.CLI__Token_Store import CLI__Token_Store
        CLI__Token_Store().save_token(token, d)


def push(d, token):
    """Push with the token written only for the push, and removed even if the push fails."""
    save_token(d, token)
    try: sgit(d, 'push')
    finally: drop_token(d)


def drop_token(d):
    """Remove the saved token after a push (it is needed only to write)."""
    for p in (os.path.join(d, '.sg_vault', 'local', 'token'), os.path.join(d, '.sg_vault', 'token')):
        if os.path.exists(p): os.remove(p)


def derive(vault_key):
    """vault_id, read_key, write_key, ref_file_id (hex strings), in this process: never via a command line."""
    from sgit_ai.crypto.Vault__Crypto import Vault__Crypto
    return Vault__Crypto().derive_keys_from_vault_key(vault_key)


def creds_path(site): return os.path.expanduser(f'~/.sg-send/obs/{site}/creds.json')


def new_vault(folder, host, token):
    """Make a vault of folder's files (no history) and push it; return its vault key."""
    out = sgit(folder, 'init', '--existing', '--base-url', host) if host else sgit(folder, 'init', '--existing')
    sgit(folder, 'commit', 'who is who (sg-obs people vault)'); push(folder, token)
    return open(os.path.join(folder, '.sg_vault', 'local', 'vault_key')).read().strip()


def readme(site):
    return (f'# {site}: who is who (private)\n\nNames, emails and account ids that testers chose to share, by the note they came with '
            '(people/<day>.jsonl). Bound to no lane, so a removal rebuilds this vault without history and deletes the old one. '
            'Made by tools/obs_people.py (sg-obs v1.7.0).\n')


def ensure(work, site, c, host, token):
    """The people vault's clone, made on first use. Returns its folder (and saves the key in creds)."""
    d = os.path.join(work, site, 'people')
    if os.path.isdir(os.path.join(d, '.sg_vault')):
        sgit(d, 'pull'); return d
    if c.get('people_vault_key'):
        os.makedirs(os.path.dirname(d), exist_ok=True)
        sgit(os.path.dirname(d), 'clone', '-', d, '--base-url', host, stdin=c['people_vault_key'] + '\n'); return d
    os.makedirs(os.path.join(d, 'people'), exist_ok=True)
    open(os.path.join(d, 'README.md'), 'w').write(readme(site))
    open(os.path.join(d, 'people', '.keep'), 'w').write('')
    c['people_vault_key'] = new_vault(d, host, token)
    save_creds(site, c)
    return d


def save_creds(site, c):
    p = creds_path(site); tmp = p + '.tmp'
    with open(tmp, 'w') as fh: json.dump(c, fh, indent=1)
    os.chmod(tmp, 0o600); os.replace(tmp, p)


def split(rows):
    """Strip the shared identity from rows (in place); return the people records."""
    out = []
    for r in rows:
        if any(k in r for k in IDF):
            rec = {'_f': r['_f'], '_at': r['_at']}
            if r.get('vid'): rec['vid'] = r['vid']
            for k in IDF:
                if k in r: rec[k] = r.pop(k)
            out.append(rec)
    return out


def append(d, recs):
    for day in sorted({x['_at'][:10] for x in recs}):
        with open(os.path.join(d, 'people', f'{day}.jsonl'), 'a') as fh:
            for x in recs:
                if x['_at'][:10] == day: fh.write(json.dumps(x, ensure_ascii=False) + '\n')


def link_into_report(rep, people_key):
    """people.link.json and the read key in .vault/owner/ro-links.json, so Explore can join who is who."""
    k = derive(people_key)
    ro_p = os.path.join(rep, '.vault', 'owner', 'ro-links.json')
    ro = json.load(open(ro_p)) if os.path.exists(ro_p) else {}
    ro['lk-people'] = {'type': 'vault', 'label': 'who is who (read-only)', 'pin': {'mode': 'latest'}, 'vault_id': k['vault_id'],
                       'read_key': base64.b64encode(bytes.fromhex(k['read_key'])).decode(), 'ref_file_id': k['ref_file_id']}
    os.makedirs(os.path.dirname(ro_p), exist_ok=True); json.dump(ro, open(ro_p, 'w'), indent=1)
    json.dump({'vault_id': k['vault_id'], 'ref_id': 'lk-people', 'type': 'vault', 'label': 'who is who (read-only)', 'pin': {'mode': 'latest'},
               'description': 'Names, emails and account ids that testers chose to share, linked read-only for Explore.'},
              open(os.path.join(rep, 'people.link.json'), 'w'), indent=1)


def purge_processed(c, host, token):
    """Ask the host to delete each lane's processed notes (they still hold the sealed originals). Returns the answers."""
    k = derive(c['data_vault_key']); codes = []
    for lane in c['tokens']:                                   # a lane's inbox is its token
        req = urllib.request.Request(f"{host}/api/vault/append/purge/{k['vault_id']}", data=json.dumps({'folder': 'processed', 'inbox': lane}).encode(), method='POST',
                                     headers={'Content-Type': 'application/json', 'x-sgraph-vault-write-key': k['write_key'], 'x-sgraph-access-token': token or 'proxy'})
        try:
            with urllib.request.urlopen(req, timeout=120) as r: codes.append(r.status)
        except urllib.error.HTTPError as e: codes.append(e.code)
    return codes


def forget(work, site, who_list):
    c = json.load(open(creds_path(site))); host, token = c['host'], os.environ.get('SG_SEND_ACCESS_TOKEN')
    who = {w.strip() for w in who_list} | {w.strip().lower() for w in who_list}
    d = ensure(work, site, c, host, token)
    fids, vids, kept, removed = set(), set(), {}, 0
    for fn in sorted(os.listdir(os.path.join(d, 'people'))):
        if not fn.endswith('.jsonl'): continue
        keep = []
        for line in open(os.path.join(d, 'people', fn)):
            try: x = json.loads(line)
            except Exception: continue
            if any(x.get(k) in who for k in IDF): fids.add(x['_f']); vids.add(x.get('vid')); removed += 1
            else: keep.append(line)
        kept[fn] = keep
    vids.discard(None)
    # 1. a fresh people vault without history; the old one hard-deleted on the host; the old clone deleted here
    fresh = tempfile.mkdtemp(prefix='obs-people-'); os.makedirs(os.path.join(fresh, 'people'))
    open(os.path.join(fresh, 'README.md'), 'w').write(readme(site)); open(os.path.join(fresh, 'people', '.keep'), 'w').write('')
    for fn, lines in kept.items(): open(os.path.join(fresh, 'people', fn), 'w').writelines(lines)
    new_key = new_vault(fresh, host, token)
    save_token(d, token); sgit(d, 'vault', 'delete-on-remote', '--yes', '.')
    shutil.rmtree(d); shutil.move(fresh, d)
    c['people_vault_key'] = new_key; save_creds(site, c)
    # 2. the data vault: the rows of those notes and of the same visitor id (pseudonymous, now unlinked) removed
    data = os.path.join(work, site, 'data'); sgit(data, 'pull'); gone = 0
    ev = os.path.join(data, 'events')
    for fn in os.listdir(ev):
        if not fn.endswith('.jsonl'): continue
        keep = []
        for line in open(os.path.join(ev, fn)):
            try: r = json.loads(line)
            except Exception: continue
            if r.get('_f') in fids or (r.get('vid') and r['vid'] in vids): gone += 1
            else: keep.append(line)
        open(os.path.join(ev, fn), 'w').writelines(keep)
    if 'nothing to commit' not in sgit(data, 'commit', f'forget on request: {gone} row(s)').lower(): push(data, token)
    # 3. the report vault's link to the new people vault
    rep = os.path.join(work, site, 'reports'); sgit(rep, 'pull'); link_into_report(rep, new_key)
    if 'nothing to commit' not in sgit(rep, 'commit', 'people vault rebuilt on a removal request').lower(): push(rep, token)
    # 4. the lanes' processed notes
    purged = purge_processed(c, host, token)
    print(f'obs_people {site}: forgot {removed} people record(s) and {gone} data row(s); people vault rebuilt without history, old one deleted; lanes purge answered {purged}')


def main():
    ap = argparse.ArgumentParser(); sub = ap.add_subparsers(dest='cmd', required=True)
    f = sub.add_parser('forget'); f.add_argument('site_dir'); f.add_argument('who', nargs='+')
    pg = sub.add_parser('purge'); pg.add_argument('site_dir')
    ap.add_argument('--work', default=os.path.expanduser('~/.sg-send/obs/work'))
    o = ap.parse_args()
    site = json.load(open(os.path.join(o.site_dir, 'site.json')))['site']
    if o.cmd == 'forget': forget(o.work, site, o.who)
    if o.cmd == 'purge':
        c = json.load(open(creds_path(site))); print('purge answers:', purge_processed(c, c['host'], os.environ.get('SG_SEND_ACCESS_TOKEN')))


if __name__ == '__main__':
    main()
