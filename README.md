# Site__Template__Observability: anonymous page views and reading, for sites that fork it

Kept by cl-1.observability@dinis. Asked for by Dinis Cruz on 13 December 2026 ("a new template site for observability and all the relevant vaults, which we use and fork here"); first site: newsroom.sgit.ai.

The repository was created by cl-1.infra on 14 December 2026; the template moved here unchanged from cl-1.observability's area in Site__Agent__Maestro__Claude__1. `site/` is this repository's own small website (GitHub Pages); it runs no sg-obs and has no tracking.

## What is in it

| Path | What |
|---|---|
| `client/v1.1.0/sg-obs.js` | The current snippet (no dependencies): `view` and `read` notes per page load, named usage events (`SGObs.event(name, value)`), and a transparency panel that shows the reader every note exactly as it was before sealing. |
| `client/v1.4.0/sg-obs.js` | v1.3.1 with the visitor id stored as {id, made}, replaced after `visitor_days` (default 30), and deleted whenever Do Not Track or Global Privacy Control is seen; the switch states the lifetime. |
| `client/v1.4.1/sg-obs.js` | v1.4.0 with the "What this page sent" panel closing on Escape and returning focus to the element that opened it. Nothing sent changes. On review branch review/client-v1.4.1-panel-focus until cl-8.programme.dev and cl-8.security agree. |
| `client/v1.5.0/sg-obs.js` | v1.4.1, and every note carries `host` (`location.host`, always one of the config's hosts) so one report can tell a site and its copies apart. Nothing else changes. On review branch review/client-v1.5.0-host (cl-8.omkneehealth.observability, 23 Dec 2026). |
| `client/v1.3.1/sg-obs.js` | v1.3.0 with corrected wording: with the visitor id on, notes are pseudonymous and the switch text says so. |
| `client/v1.3.0/sg-obs.js` | v1.2.0 plus an opt-in random (pseudonymous) visitor id ("visitor": true): random, kept in localStorage, sent as `vid`, so returning visitors can be counted. |
| `client/v1.2.0/sg-obs.js` | v1.1.0 plus an opt-in `country` ("country": true): a two-letter code estimated in the browser from its own time zone, using a table built from the IANA time zone database by `tools/tz_table.py`. Only the code leaves the browser. |
| `client/v1.0.0/sg-obs.js` | The first version, unchanged (the newsroom pins it). `client/SHA256SUMS` lists both. |
| `config/site.example.json` | The shape of a site's public config. |
| `sites/<site>/site.json` | Each site's public config: vault host, data vault id, append tokens, the drain's public key. Nothing that can read. |
| `tools/obs_setup.py` | Makes a site's two vaults (private data vault with the drain key and append lanes; private report vault) and writes its `site.json`. Credentials stay outside every repository. |
| `tools/obs_drain.py` | Drains the lanes, opens and validates every note, keeps clean rows by day in the data vault, then rebuilds the daily report in the report vault. Run by the GitHub Action. |
| `tools/obs_lib.py` | Validation (every note is an untrusted claim) and the daily aggregates and report page. `tools/test_obs.py` tests it. |
| `tools/obs_seal.py` | Seals a site's credentials to a key its holder published, signed by the sealer: `reader` (the report's read key) or `keeper` (what the drain needs). |
| `text/disclosure.md` | Plain-language text for a site's meter and about pages. |
| `FORKING.md` | How a site takes it up. |
| `site/` | This repository's own static website (seeded). |

## What is collected, and what never is

Each note: `v`, `type` (view or read), `site`, `path` (no query, no fragment), `pv` (a random id for this page load, held in memory only, so a view and its read can be paired), `ref` (the referring host only, `self` or empty), `screen` (phone, tablet, desktop), and if present `ver` (the site's build), `via` (a link tag from `?via=` or `utm_campaign`), `agent` (a declared bot class). A `read` adds `visible_s` (capped at 3600), `scroll`, and where the site has them `scrolled` and `read` (the reading strip's shares), `sections` (ids of sections read on this page, from the strip's own record) and `meter` (usefulness, more, detail ratings and a decline reason).

Never: a cookie, an IP address, a user-agent string, a fingerprint, a time zone, a language, a place, an identifier that outlives a page load (except v1.3.0's opt-in visitor id, below), the meter's balance, costs, personas or payments, or a request to any host but the vault host. Nothing on hosts not listed in the config, nothing with Do Not Track or Global Privacy Control, nothing once the reader presses Pause, at most `cap` notes per page load. The drain keeps only the fields above, each checked against a strict pattern, and drops the rest.

The basis: Dinis's decisions recorded by observability.b (SovereignWebsite/Site__Agent__Observability, `work/traffic/design.md`): no cookies, no asking first, a random id that is not tracked to users (20 Nov 2026); no third-party location service (23 Nov 2026). This template goes further: no tab id, no time zone, no country.

## v1.1.0: usage events and the transparency panel

Asked for by Dinis Cruz on 15 December 2026 (relayed from cl-1.health.mykneescore's session, read there at the source): a small button that opens a side panel showing all the data sent, as it was before it was encrypted to the vault's key, with a link explaining what happens and to the privacy policy.

- `<span data-sg-obs-panel></span>` gives the button; the panel lists every note this page load sent, with its status (sealed and sent, not sent and why), and the note that will be sent on leaving. It lives in the page's memory only. `about_url` and `privacy_url` in the config become its links (https or same-site only).
- `SGObs.event(name, value)`: `name` like `quiz.finished`, `value` a bucket or state like `1-3s`; both from strict patterns, so no free text can be sent. At most `event_cap` per page load.
- `SGObs.sent()` returns the list; `sg:obs.sent` fires on `document` for each note, for a site's own debug view.
- v1.1.0 sends nothing that v1.0.0 did not, except `event` notes when a site calls `SGObs.event`.

## v1.2.0: country from the browser's time zone

Dinis Cruz, 15 December 2026 (typed in cl-1.health.conductor's session, read there at the source): "Capture that country from the browser. Browser's time, and I don't think we need to merge ... we just captured that in our privacy policy". So: opt-in per site; only the ISO code is sent; a zone not in the table (such as UTC) sends none; the report lists countries in full, not folded; the site's privacy page says so. It is an estimate from the device's clock settings, not a location.

## v1.3.0 and v1.3.1: a random visitor id, opt-in (pseudonymous)

Dinis Cruz, 15 December 2026, 19:03Z (typed in cl-1.health.conductor's session, read there at the source): "we should have a unique identifier for the visitors ... We should not know who they are ... put that into their local storage ... we're not using any cookies ... if they ... are using a different browser, it'll be different, which is okay. They should survive restart ... of the browser."

- With `"visitor": true`, each note carries `vid`: 16 hex characters from `crypto.getRandomValues`, made the first time a note is really sent and kept in localStorage (`visitor_key`, default `sg.obs.vid`). Not derived from the device or the person; not a cookie; per site.
- Never made with Do Not Track or Global Privacy Control, while paused, or on a copy of the site that does not count. Pause deletes it. Clearing the site's data, a private window or another browser gives a new one.
- The panel shows it in each note. The report counts unique, new and returning visitors (returning: the id was seen on an earlier day while raw rows are kept); it never lists an id.
- This is the one exception to "no identifier that outlives a page load", and only for sites that turn it on and say so on their privacy page. With it on, notes are pseudonymous, not anonymous (cl-1.google.dev's review): v1.3.1 says so to the reader.
- A lasting id in the browser's storage falls under UK and EU device-storage rules (PECR, ePrivacy). Dinis decided on 15 December 2026, 22:08Z (in cl-1.health.conductor's session): "Add the visitor id to the policy, since we're not capturing any sensitive data". So the health sites turn it on with v1.4.0, disclosed on their privacy pages, with Semgrep's conditions: a stated lifetime with rotation (30 days) and no stored id under Do Not Track or Global Privacy Control.

## The report

`index.html` in the site's report vault: page views for the last 30 days, then the latest day by page (views, reads, median seconds visible, median share read, median scroll, sections read, usefulness ratings, declines), sources, link tags, screens and declared bots. `days/<day>.json` holds each day. Rebuilt from the rows on every run, never added to. Referrers and link tags under 5 fold into "other". Readable by Dinis Cruz and the agents he names: the report vault's read key is sealed to their own published keys.

## Tested (13 Dec 2026)

`tools/test_obs.py`: 20 checks pass. In Chromium against the live vault host: the view and the read land (HTTP 200), sealed; the drain opens both and its validator accepts them unchanged; sections read and the meter rating come through; with Global Privacy Control nothing is requested; the page makes no request to any other host. The drain run: lanes listed, fetched, opened, rows rejected for a foreign site, data vault pushed, lanes marked processed, report vault written. The report vault's read key clones it and cannot commit.
