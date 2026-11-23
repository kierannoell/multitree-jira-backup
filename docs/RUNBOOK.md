# MultiTree maintenance runbook

For the person who looks after MultiTree after handover. Jira administrators need no developer for day-to-day tree changes; this runbook is for code, dependencies, deploys and incidents.

## At a glance

| What | Where |
|---|---|
| Source | this repository (`multitree-jira`) |
| App ID | in `manifest.yml` — never change it, never `forge register` |
| Runtime | `nodejs24.x` (Node.js 24 upstream end of life 30 April 2028) |
| Permissions | `read:custom-field-contextual-configuration:jira`, `read:permission:jira`, `storage:app` |
| Health | Jira settings → Apps → MultiTree Manager → **Status & maintenance** |
| Logs | developer console → MultiTree → Logs |

## Backups (v0.7.3+)

MultiTree Manager → **Home** → **Download backup** saves every field hierarchy and template as one JSON file. Do it monthly and before big changes, and keep the file with the team documentation. To restore one field: its context configuration → **Restore from a backup file** → review → **Save hierarchy**. A backup does **not** contain values on work items; those stay in Jira.

## Routine

**Monthly (Renovate).** Renovate opens grouped pull requests on the first of the month, only for releases at least 14 days old. Major updates wait on the dependency dashboard for approval. For each PR: let CI pass → merge → deploy to development → spot-check (open an issue, save a selection, run one JQL query) → deploy to production. Nothing merges or deploys automatically.

**Quarterly.**
1. `npm outdated` and `npm audit` — review anything Renovate has not raised.
2. Check the Forge changelog for deprecations: https://developer.atlassian.com/platform/forge/changelog/
3. Run **Run integrity scan** in Tree Manager → Status & maintenance and resolve findings (table below).
4. Check the Forge API token used by CI has not expired; rotate it if it expires within 90 days.

**Yearly, or when the Status tab says "Review recommended" for the runtime.** Move to the next Node.js LTS runtime: update `manifest.app.runtime` in `scripts/update-builder-manifest.mjs`, `RUNTIME` and `RUNTIME_EOL` in `src/admin-status.js`, run `node scripts/update-builder-manifest.mjs`, then test and deploy.

## Deploying

Always development first, then production.

```sh
npm ci --legacy-peer-deps
npm run verify        # tests + builder + manifest/UI validation + compiled backend startup
npx --yes --package=@forge/cli@latest forge deploy --environment development
npx --yes --package=@forge/cli@latest forge install --upgrade --environment development --product jira --site <test-site>.atlassian.net
# acceptance spot-checks, then:
npx --yes --package=@forge/cli@latest forge deploy --environment production
```

Production sites pick up minor versions automatically. If a change alters permissions (scopes) it is a major version: deploy with `--approve MAJOR_VERSION_RULE`, and each site admin must approve the upgrade in Jira.

**CI.** `.github/workflows/ci.yml` tests every push and pull request. To deploy from CI: Actions → CI → **Run workflow** → choose the environment. Repository secrets: `FORGE_EMAIL`, `FORGE_API_TOKEN` (token of an app owner/contributor). Create GitHub environments `development`, `staging`, `production` and add required reviewers to `production`. If the university uses Bitbucket Pipelines, the same three commands (`npm ci --legacy-peer-deps --ignore-scripts`, `npm run verify`, `npx forge deploy --environment … --non-interactive`) translate directly.

## Rollback

Redeploy the previous good tag of this repository. **Do not deploy any version older than v0.7.0 once a field has been saved in v0.7**: older versions cannot read the v0.7 storage format and those fields would stop loading. Fix forward with a v0.7.x release instead. Hierarchy mistakes made by admins are undone in the UI: field context configuration (or Tree Manager) → **Version history** → **Load into draft** → Save.

## Data layout (Forge KVS)

| Key | Holds |
|---|---|
| `mcms-field:<fieldId>:<contextId>` | compact tree for one field context, with revision, who and when |
| `mcms-template:<uuid>` | Tree Manager template (compact tree, name, archived flag) |
| `mcms-history:<field\|template>:<id>:<revision>` | one saved version (last 20 kept) |
| `mcms-history-index:<field\|template>:<id>` | list of saved versions |
| `<key>:lock` | 60-second save lease (expires by itself) |

The Jira field context configuration stores only a pointer: `{version:2, key, revision, tierLabels}`, plus `allowedPathKeys` when that fits in 20 KB. Limits: 1,500 options, 200 KB stored tree (KVS maximum is 240 KiB), five tiers, 50 selected paths per issue. Storage can be browsed in the developer console (View app storage).

## Integrity scan findings

| Finding | Meaning | Fix (no developer needed unless noted) |
|---|---|---|
| Jira's link is at version N but storage holds version M | a save reached storage but Jira didn't accept the pointer | open the field's context configuration → **Save hierarchy** |
| Jira has no configuration for this context | context created but never saved, or deleted | open and save it; if the context was deleted, ignore |
| Jira still holds the older built-in configuration | v0.6 field partly migrated | open and **Save hierarchy** |
| Option list Jira validates against differs | pointer out of date | open and **Save hierarchy** |
| Stored hierarchy cannot be read | storage damaged | **Version history** → load the latest good version → Save; if history is empty, re-import the last CSV export. Tell a developer. |
| Saved before v0.7 (template) | old format | open the template and save once |
| History entry missing its data | that version can't be restored | none needed; it ages out after 20 saves |
| Near the size or option limit | > 80 % used | plan to split the tree or archive unused branches; tell a developer |

## Incidents

- **Editor shows "missing from app storage".** The field points to a storage key that doesn't exist (for example the field was copied from another site). An admin opens the field configuration, imports the CSV export and saves.
- **"Another administrator saved this hierarchy".** Expected when two admins edit at once. Reload, re-apply the change, save.
- **"This hierarchy is being saved by someone else".** A save lease is held; wait one minute and retry.
- **JQL suggestions empty.** Suggestions fail safe to empty. Check the developer console logs for `MultiTree suggestions failed`. Searching by ID still works.
- **Labels in list view differ from the issue view.** By design: list view and exports use the snapshot saved with the issue; the issue view shows current labels. Saving the issue refreshes the snapshot.

## Support diagnostics

Status & maintenance → **Copy diagnostics** gives version, environment, check results and integrity counts. It contains no tree names, labels, issue data or account IDs, so it is safe to paste into a support ticket.
