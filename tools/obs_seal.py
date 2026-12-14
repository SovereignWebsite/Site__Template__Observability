#!/usr/bin/env python3
"""Seal a site's sg-obs credentials to a key its holder published themselves, signed by yours:

    SGIT_PASS_FILE=<your sgit key passphrase file> python3 -I tools/obs_seal.py <site> <holder's published key .json> \
        --as reader|keeper --signer <your fingerprint> --out <file.enc>

reader: only the report vault's read key (for Dinis and the agents he names).
keeper: everything the drain needs (for cl-1.maestro and a successor of the agent that ran obs_setup.py).
The key file is a published public key: a site/keys/<name>.json (its "bundle") or a bare sgit bundle. Sealed with
sgit pki encrypt (sgit hybrid envelope v2, with the signer's signature inside); the holder opens it with
sgit pki decrypt, which verifies the signature against your imported key. Prints no credential.
"""
import argparse, json, os, subprocess, sys, tempfile

sys.dont_write_bytecode = True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('site'); ap.add_argument('key_file')
    ap.add_argument('--as', dest='role', choices=('reader', 'keeper'), required=True)
    ap.add_argument('--signer', required=True); ap.add_argument('--out', required=True)
    o = ap.parse_args()
    c = json.load(open(os.path.expanduser(f'~/.sg-send/obs/{o.site}/creds.json')))
    k = json.load(open(o.key_file)); bundle = k.get('bundle', k)
    who = k.get('agent') or bundle.get('label')
    pick = {'reader': ('site', 'host', 'report_read_key'),
            'keeper': ('site', 'host', 'data_vault_key', 'enum_key', 'tokens', 'report_vault_key', 'report_read_key', 'drain_fingerprint')}[o.role]
    with tempfile.TemporaryDirectory() as t:
        os.chmod(t, 0o700)
        b, p = os.path.join(t, 'bundle.json'), os.path.join(t, 'plain.json')
        json.dump(bundle, open(b, 'w'))
        json.dump({'type': f'sg-obs/{o.role}', 'for': who, **{x: c[x] for x in pick}}, open(p, 'w'))
        os.chmod(p, 0o600)
        if subprocess.run(['sgit', 'pki', 'import', b], capture_output=True).returncode: sys.exit('obs_seal: import of the key failed')
        pw = open(os.environ['SGIT_PASS_FILE'], 'rb').read()
        r = subprocess.run(['sgit', 'pki', 'encrypt', p, '--recipient', bundle['fingerprint'], '--fingerprint', o.signer, '-o', o.out], input=pw, capture_output=True)
        if r.returncode: sys.exit('obs_seal: encrypt failed')
    print(f'obs_seal: {o.site} sealed as {o.role} to {who} ({bundle["fingerprint"]}), signed by {o.signer}: {o.out}')


if __name__ == '__main__':
    main()
