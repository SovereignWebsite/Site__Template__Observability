# sg-obs shared report UI (Vault in Vault)

The report app for any sg-obs site, kept in its own vault so each site's report vault links it read-only as `ui/`
(ViV, https://sgit.ai/docs/vault/sub-vaults.html) and one update reaches them all. Generalised on 24 December 2026 by
cl-1.observability@dinis from the My Knee Score UI vault (sites/mykneescore.health.sovereignweb.site/ui-vault/, made by
cl-8.omkneehealth.observability@dinis), at Dinis Cruz's word in cl-1.observability's session: "yes, build the two-vault
report for send.sgit.ai".

- `app/dashboard.js` v0.7.0: the report. Per-site settings come from the report vault's `report.json`
  (`title`, `lead`, optional `fork` path prefix); without `fork` the site filter is hidden.
- `app/drain.js`: the in-app drain. When the report vault is opened writable, the dashboard reads the keeper's keys from
  `keeper/obs-keeper.json` in the report vault (host, data_vault_key, enum_key), so the vault key alone is enough to drain
  (Dinis, 24 Dec 2026). The data vault's embedded access token (`.vault/access-token.json`) is used for the writes;
  otherwise the panel asks for one, kept in memory only. Records go to the data vault's `inbox/` still sealed;
  `tools/obs_drain.py` folds them in at its next run.
- `app/explore.js` v0.9.0: Explore, every chart a filter (day, hour, visitor class, kind, page, source, screen, country) and
  the rows newest first, read in the browser from the linked data vault's cleaned rows (`data/events/<day>.jsonl`). Needs SG/App.
- `report.json` may also carry `events_about`, the site's own words for its steps (Events tab).
- `app/world.json`: country outlines, Natural Earth (public domain).

A report vault that links this UI holds: `days/`, `latest.json`, `index.html` (from the drain), `report.json`,
`dashboard.html` (the loader, `report-ui/loader.html` with the title filled in), `.vault/app.json`, `ui.link.json` and this
vault's read key in `.vault/owner/ro-links.json`, and `keeper/obs-keeper.json`.

Who can drain: anyone holding the report vault's key (its read key can see `keeper/obs-keeper.json` too), so share the
report vault only with keepers; for readers, publish the counts elsewhere.

## Status, 24 Dec 2026 (tested in SG/App at dev.vault.sgraph.ai)
v0.8.0 works end to end for send.sgit.ai. Opened with the report vault's key (writable thanks to its embedded access
token), "Drain now" runs through the host's bridge, because vault apps get no network of their own (`connect-src blob: data:`):
- the data vault is linked read-only as `data/` (`data.link.json`, its read key in `.vault/owner/ro-links.json`);
- `sg.append.list/fetch/markProcessed` with `path: 'data'` reach its lanes; the host derives the enum key from that read key,
  so the lanes were re-registered with that derived key (24 Dec; `tools/obs_drain.py` uses it too);
- the drain key is read across the link (`data/identity/private/private_key.pem`), the records opened in the page only to
  count them, then written still sealed to this report vault's `inbox/` (`sg.vfs.write`, `sg.sync.push`);
- `tools/obs_drain.py` v1.6 folds both inboxes (data and report) at its next run.
App permissions (`.vault/app.json`): `fs.read`, `fs.write: ["inbox/"]`, `append.list`, `append.read`, `append.markProcessed`.
No network permission. First run: 26 records in 10.7 s, folded by the script with 0 undecryptable, 0 rejected.
`keeper/obs-keeper.json` is used only when the app is hosted statically (outside SG/App).
Who can drain: anyone with the report vault's key; its read key also reaches the data vault's read key, so share the report
vault only with keepers. My Knee Score's UI vault (o3cz9m6i) still has the direct-call drain, which the sandbox blocks.
