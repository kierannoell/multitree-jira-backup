# MultiTree — multi-select cascading Jira field

Forge app for Jira Cloud. One custom field type, **MultiTree**, lets people pick several options at each of up to five tiers (for example Portfolio → Function → Sub-function); each tier only offers children of what is selected above it. Every tier is searchable in JQL. Administrators manage trees in the field's context configuration and reuse them through **MultiTree Manager** (Jira settings → Apps).

- **Handover to CPT (Kieran → Mohshin, Option B with Windows set-up): [docs/HANDOVER.md](docs/HANDOVER.md)**
- Install and handover: [docs/INSTALL.md](docs/INSTALL.md)
- Maintenance, deploys, incidents: [docs/RUNBOOK.md](docs/RUNBOOK.md)
- Acceptance checklist: [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md)

## Develop

Node.js 24 LTS recommended (22 works for tests).

```sh
npm ci --legacy-peer-deps      # add --ignore-scripts in containers where keytar cannot build
npm test                       # unit, validation-expression and performance tests
npm run verify                 # tests + build builder + Forge manifest/UI checks + compiled backend startup
node scripts/update-builder-manifest.mjs   # regenerate manifest.yml (validation expression, scopes, runtime)
node scripts/build-preview.mjs preview.html [field|manager]   # self-contained browser preview, no Jira
```

Edit `scripts/update-builder-manifest.mjs`, not the generated parts of `manifest.yml`. Commit `static/builder` after `npm run build:builder` (CI checks it).

## How it works

| Part | File |
|---|---|
| Issue editor (UI Kit) | `src/edit.jsx`, option building in `src/picker.js`, cascade rules in `src/model.js` |
| Issue view: current labels by ID, snapshot fallback | `src/view.jsx`, `src/view-labels.js` |
| Field context builder + Tree Manager (Custom UI) | `builder/app.js` → `static/builder` |
| Resolver (all backend calls) | `src/resolver.js` |
| Tree validation, CSV import/export, restore | `src/config.js` |
| Storage formats (compact tree, v2 pointer) | `src/storage.js` |
| Field saves (admin check, lock, revision) | `src/field-store.js` |
| Templates | `src/tree-library.js` |
| Save history (last 20) | `src/history.js` |
| JQL suggestions | `src/search-suggestions.js`, `src/suggestions.js` |
| Integrity scan, status dashboard | `src/integrity.js`, `src/admin-status.js` |

**Storage (v0.7).** Each field context's tree is stored in Forge KVS under `mcms-field:<fieldId>:<contextId>` as a compact tree (no derived data), up to 1,500 options and 200 KB. The Jira context configuration holds only a pointer `{version:2, key, revision, tierLabels}`, plus `allowedPathKeys` when it fits in 20 KB. v0.6 inline (v1) configurations keep working and move to KVS on their next save; the old tree is kept as history version 0.

**Saving.** The builder calls `saveFieldTree`; the resolver checks Jira administrator permission, takes a 60-second lease lock, compares the revision the admin started from and refuses if someone saved in between. It then returns the pointer, which the builder submits to Jira. Templates use the same lock and revision check.

**Validation.** The manifest's Jira expression always checks structure (tiers, branches, paths and display agree; children only under their own parent). It checks membership only when `allowedPathKeys` is present and labels only when `pathLabels` is present (legacy v1).

**IDs are permanent.** Labels can change; IDs and parent paths cannot be removed or moved (removal hides options from new selections but keeps saved values valid). Restoring an old version keeps later additions as removed options.

## CSV format

`tier1_id,tier1_label … tier5_id,tier5_label` plus optional `tier1_name … tier5_name` (tier names). One row per branch; leave unused trailing tiers blank; IDs can be blank for new options. Keep exported IDs when renaming. Up to 3,000 rows and 1 MB. Exports neutralise formula-like labels. Examples are in `../examples/`.

## Search

Aliases: `Tier1`–`Tier5`, `Branch`, `Path`. Values are permanent IDs; suggestions show labels and insert IDs.

```jql
"Portfolio test..Tier2" = "product"
"Portfolio test..Branch" = "digital/product"
"Portfolio test..Path" = "digital/product/discovery"
```

Quote the field-plus-alias name. (The double dot is because the test field's name ends with a period.) Tier matches one component; Branch matches a selected prefix; Path matches a selected endpoint exactly.

## Known limits

- List view, issue navigator and exports show the label snapshot saved with the issue (formatters cannot call the app). The issue view shows current labels.
- "Saved by" shows *you* / *another administrator* with a profile link; real names would need the `read:jira-user` scope.
- Rollback below v0.7.0 is not supported once a field has been saved in v0.7 (see RUNBOOK).

## Version history

- **0.7.4** — cosmetic fixes from v0.7.3 acceptance testing: Help search filters as you type; the safe-save warning now appears in the sticky Save bar so it is always in view; counts read correctly ("1 field context", "1 template"). No new permissions; storage format unchanged.
- **0.7.3** — safeguards and support centre: MultiTree Manager opens on a **Home** page (app health, integrity, last backup); **Download backup** of every hierarchy and template (JSON); **Restore from a backup file** in each field's configuration; a **safe-save guard** that lists any options a save would hide and asks for confirmation; a searchable **Help** tab with troubleshooting guides and contacts. No new permissions; storage format unchanged.
- **0.7.2** — fix: the field value is now saved from the Create and transition dialogs (the editor submits as selections change there; on the work item page it still waits for ✓).
- **0.7.1** — renamed to MultiTree: admin page is now **MultiTree Manager**; in-app text, diagnostics and docs say MultiTree. Internal keys (`mcms-*` storage keys, `mcms-tree-manager` module key) are unchanged so existing data and links keep working.
- **0.7.0** — KVS field storage (1,500 options), guarded saves, JQL suggestions, current labels in issue view, save history + restore, nodejs24.x, picker search hints, integrity scan, CI, Renovate, install/runbook/acceptance docs.
- **0.6.0** — Status & maintenance tab, issue editor stale-callback fix.
- **0.5.0** — Tree Manager templates (KVS), duplicate/archive, drag reorder.
- **0.4.0** — remove/restore options, CSV replace mode, tier names in CSV.
- **0.3.0** — per-context builder, CSV import/export, five tiers.
