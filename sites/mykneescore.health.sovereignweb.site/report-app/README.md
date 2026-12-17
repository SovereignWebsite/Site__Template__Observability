# Report app for mykneescore.health.sovereignweb.site

The vault app of the site's private report vault: `.vault/app.json` opens `dashboard.html`, which loads
`app/dashboard.js` and draws the report from the files the drain writes (`latest.json`, `days/<day>.json`), with the
world map `app/world.json` (Natural Earth, public domain). Counts only; it reads nothing outside the report vault.

Ported on 17 December 2026 by cl-8.omkneehealth.observability@dinis, at Dinis Cruz's word ("Port PHP dashboard"), from
the PHP October 2026 newsroom's vault apps (dev@php.newsroom): the public stats app (look, palette, map, helpers) and
the telemetry dashboard (path fallback and retries while the vault connects). Filters: days (click a bar, or All, Last
7) and site (main, fork under `/Site__Health__MyKneeScore/`, or both).

The drain rewrites only `index.html`, `days/` and `latest.json`, so these files stay. To publish a new version:
copy `.vault/app.json`, `dashboard.html` and `app/` into a clone of the report vault, commit and push with sgit
(the report vault key is the keeper's, in `~/.sg-send/obs/<site>/creds.json`; never in a repository).

## v0.2.0: drain from the app (17 December 2026, Dinis Cruz: "Build in-app drain")

"⬇ Drain now (keeper)" opens a panel (`app/drain.js`, loaded only when asked) ported from PrompTugal's observability
explorer (`PrompTugal/PrompTugal__Agent__Observability`, `history/assets/obs/obs-view.js`). The keeper chooses their
creds file (the JSON `tools/obs_drain.py` reads) and gives an SG/Send access token if the file has none; both stay in
the page's memory only. Seven timed steps: load the SG/Vault library v0.2.3 from newsroom.sgit.ai (pinned by SHA-256,
subresource integrity; nothing copied here), open the data vault with its vault key, list the lanes (enum key), read
the drain key from `identity/private/`, fetch and open the records (batches of 50, six in flight), write them still
sealed to the data vault's `inbox/` and push, mark them processed. `tools/obs_drain.py` (v1.5) opens and checks the
`inbox/` records exactly as the lanes' and removes the inbox files in the same commit, so the browser never changes
the counts itself. Tested end to end on 17 Dec 2026: 42 records drained by the browser in 26 s, folded by the script
(42 from inbox/, 0 rejected).

## v0.3.0 and v0.4.0: journeys, and synthetic visitors (17 December 2026)

Dinis Cruz: "Build journeys view"; "can you also add the ability to detect synthetic users (which we also need to add
which will start going through the entire site)". The Journeys tab draws, from each day's `journeys` (made by
`tools/obs_lib.py` v1.5, counts only): a flow of page-to-page steps (six columns, "left the site" marked), where visits
start and end, pages per visit and the most common paths. A visit is one anonymous visitor id's views in order of the
lane's receive time, split after 30 minutes. "Whose journeys" switches to automated visitors (`automated` in each day:
their journeys and the pages each class reached), with a coverage table. Our synthetic walker, `tools/obs_walk.mjs`,
opens every page with `?via=synthetic-<name>`; the drain classes those notes `synthetic` and keeps them apart.
