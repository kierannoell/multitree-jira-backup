# Installing MultiTree for the university

This is the path from the university's sandbox to its production Jira. Do the stages in order and do not skip the sandbox.

> **Never run `forge register`.** `manifest.yml` already holds the university app's ID (`ari:cloud:ecosystem::app/dcd2a717-823e-4d02-8ac0-72743988121d`). Registering creates a different app with separate installations, fields and storage.

## Stage 1 — Make sure the university controls the app

The app is registered to the university (originally by kieran.noell@adelaide.edu.au). Before go-live:

1. In the developer console (https://developer.atlassian.com/console/myapps), check the app is in the **university's Developer Space**. If not, use **Transfer app** (needs the Admin role in both spaces; blocked on the first two days of each month).
2. On the app's **Contributors** page, add at least two university developers with the **Admin** role.
3. Transfer **ownership** to a team-managed account, not a personal one, so a person leaving never blocks fixes.
4. Remove access that is no longer needed once the handover is signed off.

Official references:
- Work with apps in Developer Spaces: https://developer.atlassian.com/platform/forge/developer-space/developer-space-apps/
- Manage app contributors: https://developer.atlassian.com/platform/forge/manage-app-contributors/

## Stage 2 — Deploy to production

From the `multitree-jira` folder, signed in to the Forge CLI as an owner or contributor (`forge login`, using your own Atlassian API token — never share one):

```sh
npm ci --legacy-peer-deps
npm run verify
npx --yes --package=@forge/cli@latest forge lint
npx --yes --package=@forge/cli@latest forge deploy --environment production
```

If the deploy says the change needs a major version approval, run the deploy again with `--approve MAJOR_VERSION_RULE`. The CI pipeline (`.github/workflows/ci.yml`) can run this step instead; see docs/RUNBOOK.md.

## Stage 3 — Create the installation link

1. Developer console → MultiTree → **Distribution** → edit the sharing settings.
2. Choose **Sharing**. (Choose *Sharing within organization* only if the installing Jira admin belongs to an organization of the app owner.)
3. Fill in the required app details and select **Jira**.
4. Copy the installation link and send it to the university's Jira site administrator.

Reference: https://developer.atlassian.com/platform/forge/distribute-your-apps/

## Stage 4 — The university's site admin installs and approves

1. Open the installation link, choose the university's Jira site, review the permissions and approve. MultiTree requests exactly three:
   - `read:custom-field-contextual-configuration:jira` — read each field context's link to its hierarchy
   - `read:permission:jira` — check that a person is a Jira administrator before they change trees
   - `storage:app` — store hierarchies, templates and save history in Atlassian-hosted Forge storage
2. Jira settings → **Fields** → create a custom field of type **MultiTree**, name it, and set its contexts (projects and work types).
3. Open the field's context configuration and import the hierarchy CSV (or start from a saved tree in **MultiTree Manager**). Preview → Apply preview to draft → **Save hierarchy**.
4. Add the field to the relevant screens. Installing the app does not do this.
5. Run the acceptance checklist (docs/ACCEPTANCE.md) and the **Run integrity scan** button on the Status & maintenance tab.

## What does not transfer

Hierarchies, templates, history and issue values live in each Jira site's Forge storage and issues. A new site starts empty. Move a hierarchy between sites with **Export current hierarchy** (CSV) → import on the new site. Keep the IDs unchanged so JQL stays the same.
