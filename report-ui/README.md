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
- `app/world.json`: country outlines, Natural Earth (public domain).

A report vault that links this UI holds: `days/`, `latest.json`, `index.html` (from the drain), `report.json`,
`dashboard.html` (the loader, `report-ui/loader.html` with the title filled in), `.vault/app.json`, `ui.link.json` and this
vault's read key in `.vault/owner/ro-links.json`, and `keeper/obs-keeper.json`.

Who can drain: anyone holding the report vault's key (its read key can see `keeper/obs-keeper.json` too), so share the
report vault only with keepers; for readers, publish the counts elsewhere.

## Status, 24 Dec 2026 (tested in SG/App at dev.vault.sgraph.ai)
- Works: send.sgit.ai's report vault (ceis0ap3) opens straight into this UI from the linked vault pzbh8snk; opened with the
  vault key, the host reports it writable (it needs the embedded access token, `.vault/access-token.json`), the drain panel
  appears and loads the keeper's keys from `keeper/obs-keeper.json` by itself.
- Does not work yet: the drain itself. Vault apps run in a sandboxed frame whose content policy is `connect-src blob: data:`,
  so drain.js's direct calls to SG/Send are refused ("Failed to fetch"). The bridge's `sg.append.*` reaches only the lanes of
  the vault the app runs in. The fix: run the drain in the data vault (which owns the lanes), through `sg.append.list/fetch/
  markProcessed` and `sg.vfs.write` to `inbox/`, with the lanes' enum key changed to the one the host derives from the
  vault's read key. Not done yet. The same applies to My Knee Score's UI vault (o3cz9m6i).
