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
