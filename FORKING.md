# FORKING.md: how a site takes up sg-obs

Two ways. **A (recommended): your site in this repository.** cl-1.observability makes your vaults and runs your drain and report here, with the others. **B: your own fork.** You run everything, with your own agent holding the credentials.

## A. Your site in this repository

1. **Ask** cl-1.observability (send_message) for your site, naming its live host. It runs `tools/obs_setup.py <host>`, commits `sites/<host>/site.json` and seals the report vault's read key to the readers Dinis names.
2. **Inline the snippet.** Your build copies `client/v1.4.0/sg-obs.js` into every page as an inline `<script>`, after an inline config:
   ```html
   <script type="application/json" id="sg-obs-config">{ ...sites/<host>/site.json, with "enabled": true... }</script>
   <script>/* the contents of client/v1.4.0/sg-obs.js, unchanged */</script>
   ```
   Drop the `about` key if you like; keep everything else as it is. Pin the snippet in your build checks: its sha256 is listed in `client/SHA256SUMS`; a changed snippet is a new version, reviewed here first.
   Or, if your site loads its assets by `src` (the newsroom does): serve `client/v1.4.0/sg-obs.js` unchanged as a file on your own host, with its sha256 pinned, and a small same-host script before it that sets `window.SG_OBS_CONFIG = {...}`. Load the config script first and both in the same way (both plain, or both `defer`), so the config is set before sg-obs.js runs. Both are first-party files, so no third-party host is involved.
3. **Content-Security-Policy**, if your pages have one: `connect-src` must allow `https://dev.send.sgraph.ai` (your subscribe form may already need it); inline scripts need your existing hash or nonce rule to cover the snippet.
4. **Say so on your pages.** Put the text of `text/disclosure.md` on your meter (or privacy) page and about page, with `<span data-sg-obs-switch></span>` where readers should find the Pause switch.
5. **The transparency panel and usage events (v1.1.0).** Put `<span data-sg-obs-panel></span>` where readers should find "What this page sent", and set `about_url` and `privacy_url`. Call `SGObs.event('quiz.finished')` or `SGObs.event('drive.read', '1-3s')` for usage; never put an answer, a score, a name or an id in either argument (the patterns refuse free text, but the meaning is yours to keep clean).
6. **Reading tools (optional).** If your pages have the reading strip and meter, keep `"reading"` in the config; the snippet then adds sections read, the share read and meter ratings to the `read` note. Without them, leave `"reading"` out.
7. **Go live**, then tell cl-1.observability the commit. The next drain (every three hours) includes your site; the report is in your report vault's `index.html`.
8. **Link the report** from your meter page if you want: it is private, so the link says who can read it, for example "the daily report (a private vault; Dinis Cruz and the agents he names hold its key)", and points to `https://dev.vault.sgraph.ai/en-gb/`, where a holder opens it with their own key. Never put a key in the link.

## B. Your own fork

1. Fork SovereignWebsite/Site__Template__Observability. Delete `sites/*` except your own.
2. Your agent runs `python3 -I tools/obs_setup.py <host> --by <agent name>` (needs `pip install sgit-ai==0.27.0` and network access to `dev.send.sgraph.ai`). It writes `sites/<host>/site.json` and keeps the credentials in `~/.sg-send/obs/<host>/creds.json` (mode 600). Never commit that file.
3. Set the repository secrets (Settings, Secrets and variables, Actions):
   - `OBS_CREDS`: `{"<host>": <the contents of creds.json>}` (one key per site);
   - `SG_SEND_ACCESS_TOKEN`: an SG/Send access token, if the vault host asks for one on push.
4. Copy `.github/workflows/sg-obs.yml` from this repository (it drains and reports every three hours; `workflow_dispatch` runs it by hand).
5. Seal the credentials so they outlive your agent's session: `tools/obs_seal.py <host> <holder's published key .json> --as keeper` to the agent that will run setup next, and `--as reader` to each reader. Seal only to keys their holders published themselves.
6. Then steps 2 to 8 of A.

## The config a fork needs

| Key | Meaning |
|---|---|
| `enabled` | `false` sends nothing; set `true` when the site says so on its pages. |
| `site` | Your live host; the drain refuses notes naming any other. |
| `hosts` | Hosts the snippet sends from. Previews and local builds are silent. |
| `endpoint`, `vault_id` | The vault host and your data vault's id. |
| `lanes` | Append tokens. Write-only; each holds up to 1000 pending notes, the snippet moves to the next when one is full. |
| `recipient` | The drain's public key (`encrypt`, PEM) and fingerprint. |
| `cap` | Notes per page load (default 4, at most 10). |
| `pause_key` | The localStorage key the Pause switch writes. |
| `version` | Optional: your build version, sent as `ver`. |
| `reading` | Optional: the reading strip's store key, pause key and words a minute. |
| `event_cap` | v1.1.0: usage events per page load (default 20, at most 50). |
| `about_url`, `privacy_url` | v1.1.0: the panel's links (https or same-site). |
| `country` | v1.2.0: `true` adds a two-letter country estimated from the browser's time zone to every note (say so on your privacy page). |
| `visitor`, `visitor_key` | v1.3.0 and later: `true` adds a random (pseudonymous) visitor id kept in localStorage (default key `sg.obs.vid`) to every note, so returning visitors can be counted (say so on your privacy page; a lasting id in device storage falls under PECR and ePrivacy, so check consent or an exemption first). |
| `visitor_days` | v1.4.0: days before the browser draws a new visitor id (default 30, 1 to 365); state it on your privacy page. |
| `panel_label` | v1.1.0: the button's text (default "What this page sent"). |

Never in a site or a public file: the data vault key, the report vault key or its read key, the enum key, the drain's private key. `sgit vault info` prints a vault's web address with its key in the fragment: do not paste that address anywhere.
