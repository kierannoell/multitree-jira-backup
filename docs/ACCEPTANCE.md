# MultiTree v0.7.4 acceptance checklist

Run on the sandbox first (adelaideuni-sandbox.atlassian.net), then repeat the starred (★) items on the university's production site. Tick each item only after doing it in Jira. Record who ran it and when.

Tester: ____________  Site: ____________  Date: ____________

## Installation
- [ ] ★ Status & maintenance shows **MultiTree 0.7.4 · runtime nodejs24.x**; tree library is **Up to date**.
- [ ] ★ The field's context configuration saves a hierarchy, and **Version history** lists the save.
- [ ] ★ Existing work items with the field still display their paths and are editable.

## Real-size tree
- [ ] ★ Import `examples/mcms-synthetic-367-options.csv` (or the university's real CSV) in a field context: Preview → Apply → Save. No size error.
- [ ] ★ In an issue, Portfolio offers 17 options; selecting two portfolios narrows Function to their functions only; selecting functions narrows Sub-function.
- [ ] ★ Typing in each dropdown finds options by name, by parent name and by ID.
- [ ] ★ Select paths at different depths, save, reload: all paths are kept.
- [ ] ★ Create a work item and fill the field **in the Create dialog**: the work item is created with the value saved (no "couldn't save the value" warning). Repeat on a transition screen if the field is on one.
- [ ] ★ With the 367-option tree, Jira accepts the save (validation without `allowedPathKeys`). Try a deliberately broken value via REST if you can: Jira should reject it.

## Search
- [ ] ★ In advanced search, type `"<field>.Tier1" = ` — suggestions show labels; choosing one inserts the ID.
- [ ] ★ Same for Tier2, Tier3, Branch and Path (Branch/Path insert `id/id/id`).
- [ ] ★ `"Portfolio test..Tier3" = "sydney"` returns FFT-1. Branch and Path queries return the expected issues.

## Labels
- [ ] Rename an option that FFT-1 uses and save. The issue view shows the new label without editing FFT-1.
- [ ] The list view / issue navigator still shows the old label until FFT-1 is saved again (expected).

## Safe saving and history
- [ ] Open the same field configuration in two tabs. Save in tab A, then in tab B: B is refused with "Another administrator saved…" and nothing is overwritten.
- [ ] ★ Version history shows who and when for each save. Load an older version into the draft, save: options added later appear under Removed options and existing issue values still display.
- [ ] ★ Tree Manager: edit and save a template twice; its version history shows both versions and restore works.
- [ ] Removing a path that is in use is refused ("cannot be removed or moved").

## Safeguards (0.7.3, refined in 0.7.4)
- [ ] ★ MultiTree Manager opens on **Home**; **Download backup** saves a .json file and "Last backup" updates.
- [ ] ★ In a field's configuration, **Restore from a backup file** loads that field's copy into the draft; nothing changes until Save hierarchy.
- [ ] ★ Removing an option and saving shows "This save hides N options…" in the Save bar at the bottom of the screen (visible without scrolling); **Go back and review** saves nothing.
- [ ] ★ **Help** tab: typing "missing" filters the list as you type (no Enter needed) and finds "The field will not load or edit".

## Permissions
- [ ] ★ A non-admin user cannot open Tree Manager data, save a field tree or read history (error "Jira administrator access required").
- [ ] ★ A non-admin can still view and edit the field on issues.

## Health
- [ ] ★ Status & maintenance → **Run integrity scan**: no "Action required" findings. Resolve any "Review" items using docs/RUNBOOK.md.
- [ ] ★ **Copy diagnostics** output contains no tree names, labels or account IDs.

## Sign-off
Accepted by: ____________  Role: ____________  Date: ____________
