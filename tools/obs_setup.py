#!/usr/bin/env python3
"""Make one site's sg-obs vaults and lanes. Run once per site, by the agent that will hold the credentials:

    python3 -I tools/obs_setup.py <site host> --by <agent name> [--lanes 8]

1. the PRIVATE data vault (obs-<site>-data): a README, the drain key (identity/private/, an RSA-4096 pair made here;
   only its public half leaves the vault), identity/lanes.json (each lane by the SHA-256 of its token, the anchor the
   server holds); then the append lanes configured on it, and an enum key that lists them;
2. the PRIVATE report vault (obs-<site>-reports): a README and a first index.html; the drain writes the daily
   reports into it. Its read key is what Dinis and the agents he names are given, sealed to their own keys;
3. the public config, sites/<site>/site.json in this repository: the vault host, the data vault id, the lanes'
   append tokens and the drain's public key. Public on purpose: a token can only append, the key can only encrypt;
4. the credentials (both vault keys, the enum key, the tokens) in ~/.sg-send/obs/<site>/creds.json (mode 600),
   outside every repository. tools/obs_seal.py seals them to a published key; the GitHub Action reads them from the
   repository secret OBS_CREDS.
Prints no credential. Needs network access to the vault host (an SG/Send access token in SG_SEND_ACCESS_TOKEN, or a
proxy that adds it).
"""
import argparse, datetime, hashlib, json, os, re, secrets, subprocess, sys, urllib.request

sys.dont_write_bytecode = True
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
h = lambda s: hashlib.sha256(s.encode()).hexdigest()


def post(url, body, headers):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method='POST', headers={'Content-Type': 'application/json', **headers})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read() or b'{}')


def sgit(cwd, *a):
    r = subprocess.run(['sgit', *a], cwd=cwd, capture_output=True, text=True)
    if r.returncode: sys.exit(f'obs_setup: sgit {a[0]} failed (exit {r.returncode})')   # its output can hold a key: not echoed
    return r.stdout


def wjson(p, obj, mode=None):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w') as f: f.write(json.dumps(obj, indent=1, ensure_ascii=False) + '\n')
    if mode: os.chmod(p, mode)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('site', help='the live host, e.g. newsroom.sgit.ai')
    ap.add_argument('--by', required=True, help='the agent that runs this and holds the credentials')
    ap.add_argument('--lanes', type=int, default=8)
    ap.add_argument('--host', default='https://dev.send.sgraph.ai')
    o = ap.parse_args()
    if not re.match(r'^[a-z0-9.-]{3,100}$', o.site): sys.exit('obs_setup: a plain host name, please')
    slug = o.site.replace('.', '-')
    home = os.path.expanduser(f'~/.sg-send/obs/{o.site}')
    creds_p = os.path.join(home, 'creds.json')
    if os.path.exists(creds_p): sys.exit(f'obs_setup: {creds_p} exists; this site is set up already')
    os.makedirs(home, mode=0o700, exist_ok=True)
    token = os.environ.get('SG_SEND_ACCESS_TOKEN', 'proxy')
    from sgit_ai.crypto.PKI__Crypto import PKI__Crypto
    from sgit_ai.crypto.Vault__Crypto import Vault__Crypto
    pki, today = PKI__Crypto(), datetime.datetime.now(datetime.timezone.utc).strftime('%-d %B %Y')
    made = f'Made by {o.by} on {today} with tools/obs_setup.py from SovereignWebsite/Site__Template__Observability.'

    def create(name, readme):
        d = os.path.join(home, name)
        sgit(home, 'create', name, '--base-url', o.host, '--no-push')
        open(os.path.join(d, 'README.md'), 'w').write(readme)
        return d

    def push(d, msg):
        sgit(d, 'commit', msg)
        from sgit_ai.cli.CLI__Token_Store import CLI__Token_Store
        CLI__Token_Store().save_token(token, d)   # never on the command line; written only for the push
        try: sgit(d, 'push')
        finally:
            for t_ in (os.path.join(d, '.sg_vault', 'local', 'token'), os.path.join(d, '.sg_vault', 'token')):
                if os.path.exists(t_): os.remove(t_)
        return open(os.path.join(d, '.sg_vault', 'local', 'vault_key')).read().strip()

    # 1. the data vault, the drain key, the lanes
    data = create(f'obs-{slug}-data', f'# {o.site}: page views and reading (private data vault)\n\n{made}\n\n'
                  f'sg-obs.js on {o.site} seals one note per page opened and one per page left to the drain key (identity/) and appends it to this '
                  "vault's write-only lanes. The drain (tools/obs_drain.py, run by the template repository's GitHub Action) opens them, keeps the "
                  'clean rows by day in events/<day>.jsonl and writes the daily report to the report vault. No IP address, cookie, user-agent string '
                  'or identifier that outlives a page load is ever in a note. Private: this vault holds the drain key.\n')
    priv, pub = pki.generate_encryption_key_pair()
    fp = pki.compute_fingerprint(pub)
    os.makedirs(os.path.join(data, 'identity', 'private'), exist_ok=True)
    open(os.path.join(data, 'identity', 'private', 'private_key.pem'), 'w').write(pki.export_private_key_pem(priv))
    pub_pem = pki.export_public_key_pem(pub)
    wjson(os.path.join(data, 'identity', 'public-bundle.json'), {'encrypt': pub_pem, 'fingerprint': fp, 'label': f'{o.site} sg-obs drain'})
    toks = [secrets.token_hex(32) for _ in range(o.lanes)]
    wjson(os.path.join(data, 'identity', 'lanes.json'), {'about': 'The append lanes, in order, by the SHA-256 of each token (the anchor the server holds). configure replaces the whole list: to add a lane, send every anchor again.',
                                                         'lanes': [{'n': i + 1, 'anchor': h(t)} for i, t in enumerate(toks)]})
    data_vk = push(data, 'the data vault: README, drain key, lanes')
    data_id = data_vk.split(':')[-1]
    enum_key = secrets.token_hex(32)
    wk = Vault__Crypto().derive_keys_from_vault_key(data_vk)['write_key']
    r = post(f'{o.host}/api/vault/append/configure/{data_id}', {'append_anchors': [h(t) for t in toks], 'enum_key_hash': h(enum_key)},
             {'x-sgraph-vault-write-key': wk, 'x-sgraph-access-token': token})
    if r.get('status') != 'configured': sys.exit(f'obs_setup: configure answered {r.get("status")}')

    # 2. the report vault
    rep = create(f'obs-{slug}-reports', f'# {o.site}: readers (private report vault)\n\n{made}\n\nindex.html is the daily report, '
                 'rebuilt by the drain from the data vault: views, reads, time visible, share read, sections read, sources, screens; counts only. '
                 'days/<day>.json holds each day. Readable by Dinis Cruz and the agents he names, with the read key sealed to their own keys.\n')
    open(os.path.join(rep, 'index.html'), 'w').write(f'<!doctype html><meta charset="utf-8"><title>Readers of {o.site}</title><p>No report yet: the first drain writes it.</p>\n')
    rep_vk = push(rep, 'the report vault: README')
    rk = Vault__Crypto().derive_keys_from_vault_key(rep_vk)['read_key']
    rk = rk if isinstance(rk, str) else rk.hex()

    # 3. the public config, in this repository
    wjson(os.path.join(ROOT, 'sites', o.site, 'site.json'), {
        'about': f'sg-obs public config for {o.site} ({o.by}, {today}). Public on purpose: each append token can only write to its lane, and the key can only encrypt. Inline it in a <script type="application/json" id="sg-obs-config"> next to sg-obs.js. Never put a read key, a vault key or the enum key here.',
        'enabled': False, 'site': o.site, 'hosts': [o.site], 'endpoint': o.host, 'vault_id': data_id, 'lanes': toks,
        'recipient': {'fingerprint': fp, 'encrypt': pub_pem}, 'cap': 4, 'pause_key': 'sg.obs.off'})

    # 4. the credentials, outside every repository
    wjson(creds_p, {'site': o.site, 'host': o.host, 'data_vault_key': data_vk, 'enum_key': enum_key, 'tokens': toks,
                    'report_vault_key': rep_vk, 'report_read_key': f'{rk}:{rep_vk.split(":")[-1]}', 'drain_fingerprint': fp, 'made': today, 'by': o.by}, 0o600)
    print(f'obs_setup: {o.site}: data vault {data_id} ({o.lanes} lanes configured), report vault {rep_vk.split(":")[-1]}; drain key {fp}; '
          f'sites/{o.site}/site.json written (enabled: false until the site is ready); credentials in {creds_p}')


if __name__ == '__main__':
    main()
