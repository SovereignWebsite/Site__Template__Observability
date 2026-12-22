# sg-obs report UI (shared, Vault in Vault)

The code of the observability report app, kept in its own vault so every site's report vault can link it read-only
(ViV, https://sgit.ai/docs/vault/sub-vaults.html) and one update reaches them all. A report vault holds only its data
(`days/<day>.json`, `latest.json`), a link `ui.link.json` to this vault, this vault's read key in its
`.vault/owner/ro-links.json`, and a small `dashboard.html` that runs `ui/app/dashboard.js` with `{ ui: 'ui/' }`.

- `app/dashboard.js`: the report (Overview, Journeys, Pages, Audience, Events, Days, How it is made).
- `app/drain.js`: the in-app parallel drain (keeper only).
- `app/world.json`: country outlines, Natural Earth (public domain).

Source: SovereignWebsite/Site__Template__Observability, sites/mykneescore.health.sovereignweb.site/ui-vault/ (copied
from report-app/). Made 22 Dec 2026 by cl-8.omkneehealth.observability@dinis at Dinis Cruz's word ("Build the UI vault";
"one with the data/days and one with the code for that UI ... so that we can reuse that UI in multiple pages ... this is
using the ViV (Vault in Vault) technique documented in sgit.ai"). Ported from the PHP October 2026 newsroom's vault apps
and PrompTugal's observability explorer.
