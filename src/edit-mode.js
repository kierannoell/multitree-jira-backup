// How the issue editor hands its value to Jira, by where it is rendered.
// Work item page ('issue-view'): the person confirms with ✓; blur must not save half-finished selections.
// Create / transition dialogs, portal requests and bulk edit: Jira only receives a value that the
// field has submitted before the dialog's own button is pressed, so the editor submits on every change
// (nothing is saved until the dialog is confirmed). Unknown contexts behave like the work item page.
const SUBMIT_ON_CHANGE = new Set(['issue-create', 'issue-transition', 'portal-request', 'issue-bulk-edit']);
export function editMode(renderContext) {
  const dialog = SUBMIT_ON_CHANGE.has(renderContext);
  return { submitOnChange: dialog, disableSubmitOnBlur: !dialog, hideActionButtons: dialog };
}
