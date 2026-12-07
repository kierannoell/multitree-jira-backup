# MultiTree handover – Kieran to Mohshin (Option B: fresh registration)

MultiTree is handed from **Kieran Noell** to **Mohshin Patel** (technical owner), with **Matthew Vink** approving.

**Option B** means Mohshin registers a **new** Forge app from this repo under his own account or the University Developer Space. Nothing is transferred: the new app belongs to the University from day one. The old app (registered by Kieran, ID ending `…72743988121d`) is retired once the new one is working on the sandbox. Production has never had the old app, so production only ever runs the new one.

> Golden rules: run `forge register` **once**, in Part 2, and never again. Never deploy a version older than 0.7.0. Always deploy to the sandbox (development) before production. Nobody shares logins or API tokens.

---

## Phases at a glance

| # | Phase | Who | When |
|---|---|---|---|
| 0 | Install software on Mohshin's Windows laptop (safe install) | Mohshin | Before the session |
| 1 | Prepare | Kieran | Before the session |
| 2 | Mohshin's login | Mohshin | Session, part 1 |
| 3 | Register the new app | Mohshin, Kieran watching | Session, part 2 |
| 4 | Put it on the sandbox and swap the field | Mohshin, Kieran watching | Session, part 3 |
| 5 | Test on the sandbox | Mohshin | Session, part 4 |
| 6 | Retire the old app | Kieran | After the session |
| 7 | Production go-live | Kieran raises the CR, Matt approves, Mohshin installs | Approved change window |
| 8 | Hypercare, sign-off and Kieran's exit | Mohshin, Matt, Kieran | First 2 weeks, then before May 2027 |

---

## Phase 0 – Software on Mohshin's Windows laptop (safe install)

Safety rules for every install:

1. **Check Company Portal first.** If IT offers the tool there, use that version. It's the most locked-down option.
2. Otherwise download **only from the vendor's own website** (links below). Don't use download mirrors, third-party package managers or version switchers.
3. Before running an installer, **check its digital signature**: right-click the file → Properties → **Digital Signatures**. The signer must match the table. If there's no signature or a different name, delete the file and tell Kieran.
4. For Node.js, also **check the checksum** (steps below).
5. Run installers with default options. Don't change PowerShell security settings unless a step below says to and IT agrees.

| Software | Why | Official download | Signed by | Check (PowerShell) |
|---|---|---|---|---|
| Node.js 24 (includes npm) | Builds and tests the app; Forge runs on Node 24 | https://nodejs.org/dist/latest-v24.x/ → `node-v24.x.x-x64.msi` | OpenJS Foundation | `node --version` → v24.x |
| Git for Windows | Gets and saves the code | https://git-scm.com/download/win → 64-bit installer | Johannes Schindelin | `git --version` |
| GitHub CLI | GitHub sign-in and cloning | https://cli.github.com → Windows installer (.msi) | GitHub, Inc. | `gh --version` |
| Forge CLI | Register, deploy and install the app | Installed with npm from Atlassian's official `@forge/cli` package (below) | – | `forge --version` |
| VS Code (optional) | Reading code; running the AI fix prompts | https://code.visualstudio.com | Microsoft Corporation | – |
| Password manager | Stores the Atlassian API token | University-approved one | – | – |

**Node.js 24 checksum check** (after downloading the .msi to Downloads):

```
Get-FileHash $HOME\Downloads\node-v24*-x64.msi -Algorithm SHA256
```

Open https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt and find the line for the same file name. The long code must match exactly.

Use the **v24** installer from that link, not the "LTS" button on the nodejs.org home page, which may give a newer major version. The app and CI use Node 24.

**Forge CLI** (after Node is installed; close and reopen PowerShell first):

```
npm install -g @forge/cli@latest
forge --version
```

This comes from Atlassian's official npm package `@forge/cli`. If PowerShell says "running scripts is disabled", ask IT whether you can run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` (Microsoft's standard setting for developers), or use **Command Prompt** instead of PowerShell for every command in this guide.

Also needed: a University Atlassian account with Jira admin on the sandbox (and production later), and a GitHub account with access to this repo.

Other notes:

- Close and reopen PowerShell after each install.
- `forge login` stores the token in **Windows Credential Manager**. Always use the global `forge` command, never `npx forge`.

- [ ] Each installer came from Company Portal or the official site, and its signature matched the table
- [ ] Node.js checksum matched
- [ ] All four **Check** commands show a version number (screenshot them)

## Phase 1 – Prepare (Kieran)

- [ ] Repo on GitHub (this one) and Mohshin added as **Admin** (Settings → Collaborators)
- [ ] Sandbox → MultiTree Manager → Home → **Run integrity scan** (clean) → **Download backup**; send the `.json` file to Mohshin
- [ ] List the sandbox quick filters and swimlanes that use University Area (board settings), to re-check after the swap
- [ ] Decide where the new app is billed: a University Developer Space (preferred). Licensing to confirm how Forge usage is paid
- [ ] Book a 90-minute session with Mohshin for Phases 2–5

## Phase 2 – Mohshin's login (Mohshin)

1. id.atlassian.com → Security → API tokens → **Create API token**. Name "Forge CLI MultiTree", expiry 1 year. Save it in the password manager. Add a calendar reminder two weeks before it expires.
2. In PowerShell:

```
forge login
forge whoami
gh auth login
```

- [ ] `forge whoami` shows Mohshin
- [ ] `gh auth login` completed (GitHub.com → HTTPS → Login with a web browser)

## Phase 3 – Register the new app (Mohshin)

```
cd $HOME\Desktop
gh repo clone kierannoell/multitree-jira
cd multitree-jira
npm ci --legacy-peer-deps --ignore-scripts
npm run verify
```

- [ ] `npm run verify` ends with **91 passing tests** and "Compiled Forge backend startup and dispatch passed"

```
forge register
```

- Name the app **MultiTree**. If asked for a Developer Space, choose (or create) the University one.

```
git diff manifest.yml
```

- [ ] Only the `id:` line under `app:` changed (new app ID)

```
git checkout -b register-mohshin
git commit -am "Register MultiTree under Mohshin / University Developer Space"
git push -u origin register-mohshin
gh pr create --fill
```

- [ ] Pull request opened, CI passed, merged into `main`
- [ ] New app ID written into the ownership register (end of this page)

## Phase 4 – Sandbox: install and swap the field (Mohshin, Kieran watching)

```
git checkout main
git pull
forge deploy --environment development
forge install --environment development --site adelaideuni-sandbox.atlassian.net --product jira
forge install list
```

- [ ] Permissions approved during install (three: field context configuration, permissions, app storage)
- [ ] `forge install list` shows the sandbox **Up-to-date**
- [ ] Jira settings → Apps shows **two** MultiTree apps for now (expected)

In Jira (sandbox):

1. Jira settings → Work items → Fields → **University Area** → rename it to **University Area (retired)**. This stops two fields having the same name.
2. **Create field** → choose the **MultiTree** field type from the new app → name it **University Area**.
3. Set the context to match the old field (same spaces and work types) and add it to the same screens (Initiative, Value Cycle, Epic).
4. Open the new field's configuration → **Restore from a backup file** → choose Kieran's backup → check the draft → **Save hierarchy**.
5. New MultiTree Manager → Home → **Run integrity scan** (clean) → **Download backup**.
6. Check the quick filters and swimlanes from the Phase 1 list. Queries that use the field name work as soon as tickets are tagged; fix any that use the old field ID (`cf[10318]`).
7. Re-tag any sandbox tickets you still need (values on the old field don't move).

- [ ] New field created, tree restored, integrity scan clean, backup downloaded
- [ ] Quick filters and swimlanes checked

## Phase 5 – Test on the sandbox (Mohshin)

- [ ] MultiTree Manager → Status shows **0.7.4**
- [ ] Create an Epic with University Area at different levels (e.g. Academic; Corporate → Finance); it saves with no warning and shows correctly
- [ ] Search `"University Area.Tier1" = "corporate"` finds it
- [ ] Help: typing "swimlane" filters without pressing Enter
- [ ] Field configuration: remove an option → Save → warning appears in the Save bar → **Go back and review** → **Discard draft**
- [ ] Developer console → new MultiTree → Usage and costs and Logs are visible
- [ ] Billing admins on the new app's Developer Space: Mohshin and a team mailbox; payment arrangement in place

## Phase 6 – Retire the old app (Kieran)

Run from Kieran's **old** local folder (it still has the old app ID in `manifest.yml`):

```
forge uninstall --environment development --site adelaideuni-sandbox.atlassian.net --product jira
```

- [ ] Old app uninstalled from the sandbox
- [ ] "University Area (retired)" field moved to trash once nothing needs it
- [ ] Developer console → old app → deleted or archived
- [ ] Kieran's old local copies deleted

## Phase 7 – Production go-live

1. Kieran raises the CR (linked to CHG0042746) with the test record and this checklist; Matt approves. Check there's no December change freeze.
2. Mohshin, on the day:

```
git checkout main
git pull
npm ci --legacy-peer-deps --ignore-scripts
npm run verify
forge deploy --environment production
forge install --environment production --site adelaideuni.atlassian.net --product jira
forge install list
```

3. Jira production: create the **University Area** field (MultiTree type) → context → **Restore from a backup file** (latest sandbox backup) → Save hierarchy → integrity scan → add to Initiative, Value Cycle and Epic screens (with CHG0042746). Make it required last, after checking automations.
4. Smoke test: create a test Epic, check it saves and is found by `"University Area.Tier1" = "corporate"`, then delete it. Download the first production backup.
5. Backout: remove the field from screens (minutes, no data loss); bad version → `git checkout <last good tag>` and `forge deploy --environment production`; never uninstall as a backout.

- [ ] Production shows 0.7.4 with **no DEV badge**
- [ ] Smoke test passed; first production backup saved; CR updated

## Phase 8 – Hypercare, sign-off and Kieran's exit

Hypercare (first 2 weeks):

- [ ] Daily: Logs in the developer console, integrity scan, questions log
- [ ] After one week: Usage and costs recorded (calls, duration, errors, cost)
- [ ] CI secrets from a team/service account: repo → Settings → Secrets and variables → Actions → `FORGE_EMAIL`, `FORGE_API_TOKEN`; Environments `development` and `production` (production needs a reviewer)
- [ ] Org restructure (1 January) applied to the production tree; backup downloaded after
- [ ] Sandbox test tickets deleted (SINIT-36 to SINIT-39)

Sign-off and exit:

- [ ] Matt signs off
- [ ] Repo transferred to the University GitHub organisation (Settings → General → Transfer); Kieran removed as collaborator
- [ ] Kieran's Forge API token revoked (id.atlassian.com → Security → API tokens)
- [ ] Mohshin runs `git pull`, `npm run verify` and `forge deploy --environment development` successfully after Kieran's removal

---

## Troubleshooting (Windows)

| You see | Cause | Fix |
|---|---|---|
| running scripts is disabled | PowerShell script policy | Ask IT about `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, or use Command Prompt |
| `forge` / `node` not recognised | Shell opened before install | Close and reopen PowerShell |
| Not logged in | Using `npx forge`, or token expired | Use global `forge`; create a new token and `forge login` |
| CLI couldn't store credentials | `npx forge` or Credential Manager blocked | Use global `forge`; allow Credential Manager |
| npm error ENOENT … package.json | Not in the `multitree-jira` folder | `cd multitree-jira`; check with `pwd` |
| Need to install the following packages: forge@… | `npx forge` outside the project | Type **n**; use global `forge` |
| Insufficient permissions | Wrong account, or using the old app ID | `forge whoami`; check `manifest.yml` has the new app ID |
| Node v26 (or other) shown | Wrong installer used | Uninstall it (Settings → Apps), install `node-v24.x.x-x64.msi` from nodejs.org/dist/latest-v24.x/ |

## Ownership register

| Item | Before | After |
|---|---|---|
| Technical owner | Kieran Noell | Mohshin Patel |
| App owner / approver | – | Matthew Vink (confirm) |
| Backup developer | – | [name] |
| App ID | …72743988121d (Kieran, retired) | [new app ID from Phase 3] |
| Developer Space and billing | – | [University Developer Space] |
| Billing admins (usage alerts) | – | Mohshin, [team mailbox] |
| Code repository | github.com/kierannoell/multitree-jira | [University org]/multitree-jira |
| CI secrets | Not set | [service account; token expiry] |
| Installations | Sandbox (old app, development) | Sandbox (new app, development) + production (new app, production) |
| Mohshin's API token expiry | – | [date] |
| Backups kept in | – | [location] |
