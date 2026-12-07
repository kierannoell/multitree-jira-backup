// Evidence-based status for the MultiTree administration dashboard.
// Rule: never report "ok" unless this session holds evidence for it.
export const APP_VERSION = '0.7.4';

// "1 template", "2 templates": used wherever the app reports counts.
export const countOf = (n, singular, plural = singular + 's') => `${n} ${n === 1 ? singular : plural}`;
export const RUNTIME = 'nodejs24.x';
// Node.js 24 upstream end of life. Forge retires runtimes around upstream EOL.
export const RUNTIME_EOL = '2028-04-30';
export const STATUS = { OK: 'ok', REVIEW: 'review', ACTION: 'action', UNCHECKED: 'unchecked' };
export const STATUS_LABEL = { ok: 'Up to date', review: 'Review recommended', action: 'Action required', unchecked: 'Not checked' };

const daysBetween = (from, to) => Math.floor((Date.parse(to) - Date.parse(from)) / 86400000);

export function runtimeStatus(today, eol = RUNTIME_EOL, runtime = RUNTIME) {
  const days = daysBetween(today, eol);
  if (!Number.isFinite(days)) return { status: STATUS.UNCHECKED, detail: 'Runtime date could not be checked.' };
  if (days < 0) return { status: STATUS.ACTION, detail: `${runtime} passed end of life on ${eol}. A developer must move the app to a supported Node.js runtime and redeploy.` };
  if (days <= 180) return { status: STATUS.REVIEW, detail: `${runtime} reaches end of life on ${eol} (${days} days). Plan a developer update to the next Node.js LTS runtime.` };
  return { status: STATUS.OK, detail: `${runtime} is supported until ${eol}.` };
}

// evidence: { library: {state:'unchecked'|'ok'|'failed', at?, error?, count?}, dirty, environment, preview, busy, today }
export function dashboardItems(evidence) {
  const { library = { state: 'unchecked' }, integrity = { state: 'unchecked' }, backup = { state: 'unchecked' }, dirty = false, environment, preview = false, busy = false, today = new Date().toISOString() } = evidence;
  const items = [];
  if (library.state === 'ok') items.push({ key: 'library', title: 'Tree library and admin permission', status: STATUS.OK,
    detail: `Loaded ${library.count ?? 0} saved ${library.count === 1 ? 'tree' : 'trees'} at ${library.at}. Storage and the Jira administrator check responded.`, audience: 'admin' });
  else if (library.state === 'failed') items.push({ key: 'library', title: 'Tree library and admin permission', status: STATUS.ACTION,
    detail: `The library did not load: ${library.error || 'unknown error'}. Saving templates is blocked until it loads. Try Refresh library; if it keeps failing, contact the app maintainer.`, audience: 'admin' });
  else items.push({ key: 'library', title: 'Tree library and admin permission', status: STATUS.UNCHECKED, detail: 'No successful library request yet in this session.', audience: 'admin' });

  if (integrity.state === 'ok') {
    const r = integrity.result || {};
    const status = r.action > 0 ? STATUS.ACTION : r.review > 0 ? STATUS.REVIEW : STATUS.OK;
    items.push({ key: 'integrity', title: 'Integrity scan', status, audience: 'admin',
      detail: `Scanned ${r.fields ?? 0} field ${r.fields === 1 ? 'context' : 'contexts'} and ${r.templates ?? 0} ${r.templates === 1 ? 'template' : 'templates'} at ${integrity.at}: ${r.action ?? 0} need action, ${r.review ?? 0} to review, ${r.ok ?? 0} healthy.` });
  } else if (integrity.state === 'failed') items.push({ key: 'integrity', title: 'Integrity scan', status: STATUS.ACTION, audience: 'admin',
    detail: `The scan did not complete: ${integrity.error || 'unknown error'}. Try again; if it keeps failing, contact the app maintainer.` });
  else items.push({ key: 'integrity', title: 'Integrity scan', status: STATUS.UNCHECKED, audience: 'admin', detail: 'Not run in this session. Select Run integrity scan.' });

  // Backup evidence: the last downloaded backup recorded by the app (see src/backup.js).
  if (backup.state === 'ok' && backup.at) {
    const age = daysBetween(backup.at, today);
    items.push(age > 90
      ? { key: 'backup', title: 'Hierarchy backup', status: STATUS.REVIEW, audience: 'admin', detail: `Last backup ${age} days ago. Download a new backup from Home.` }
      : { key: 'backup', title: 'Hierarchy backup', status: STATUS.OK, audience: 'admin', detail: `Last backup ${age === 0 ? 'today' : age + ' days ago'} (${countOf(backup.fields, 'field context')}, ${countOf(backup.templates, 'template')}).` });
  } else if (backup.state === 'none') items.push({ key: 'backup', title: 'Hierarchy backup', status: STATUS.REVIEW, audience: 'admin', detail: 'No backup has been downloaded yet. Download one from Home.' });
  else items.push({ key: 'backup', title: 'Hierarchy backup', status: STATUS.UNCHECKED, audience: 'admin', detail: 'Backup status not loaded in this session.' });

  items.push(dirty
    ? { key: 'draft', title: 'Unsaved changes', status: STATUS.REVIEW, detail: 'This page has unsaved edits. Save or discard them before leaving.', audience: 'admin' }
    : { key: 'draft', title: 'Unsaved changes', status: STATUS.OK, detail: 'No unsaved edits on this page.', audience: 'admin' });

  if (busy) items.push({ key: 'operation', title: 'Current operation', status: STATUS.REVIEW, detail: 'A save or library request is in progress. Do not close the page.', audience: 'admin' });

  const env = preview ? 'local preview' : (environment || '').toLowerCase();
  if (preview) items.push({ key: 'environment', title: 'Environment', status: STATUS.REVIEW, detail: 'Local preview. Nothing is saved to Jira.', audience: 'maintainer' });
  else if (env === 'production') items.push({ key: 'environment', title: 'Environment', status: STATUS.OK, detail: 'Production installation.', audience: 'maintainer' });
  else if (env) items.push({ key: 'environment', title: 'Environment', status: STATUS.REVIEW, detail: `${environment} installation. Use production for live company work.`, audience: 'maintainer' });
  else items.push({ key: 'environment', title: 'Environment', status: STATUS.UNCHECKED, detail: 'Jira did not report an environment.', audience: 'maintainer' });

  const rt = runtimeStatus(today);
  items.push({ key: 'runtime', title: 'Forge runtime', ...rt, audience: 'maintainer' });
  items.push({ key: 'dependencies', title: 'Dependencies and Forge CLI', status: STATUS.UNCHECKED,
    detail: 'The app cannot check this from inside Jira. A developer runs npm outdated, npm audit and forge lint each quarter.', audience: 'maintainer' });
  return items;
}

export function overallStatus(items) {
  if (items.some(i => i.status === STATUS.ACTION)) return STATUS.ACTION;
  if (items.some(i => i.status === STATUS.REVIEW)) return STATUS.REVIEW;
  if (items.some(i => i.status === STATUS.UNCHECKED)) return STATUS.UNCHECKED;
  return STATUS.OK;
}

// Which changes need a developer. Shown to admins so they know when to escalate.
export const CHANGE_GUIDE = [
  ['Add, rename, reorder or remove options', false, 'Tree Manager or the field’s context configuration'],
  ['Import or export a CSV hierarchy', false, 'Tree Manager or the field’s context configuration'],
  ['Copy a saved tree into a field', false, 'Field context configuration → Start from a saved tree'],
  ['Add the field to a project or screen', false, 'Jira settings → Fields (standard Jira admin)'],
  ['Download a backup or restore a field from one', false, 'MultiTree Manager → Home; field context configuration → Restore from backup file'],
  ['Fix an integrity-scan finding (relink, restore a version)', false, 'Field context configuration → Save hierarchy or Version history'],
  ['Change how the app works (code)', true, 'Developer: change source, test, forge deploy'],
  ['Update dependencies or Forge runtime', true, 'Developer: update, test, forge deploy'],
  ['Change app permissions (scopes)', true, 'Developer deploys; a Jira site admin approves the upgrade']
];

// Privacy-safe support report: no tree names, option labels, issue data, account IDs or tokens.
export function diagnostics({ items, environment, preview, moduleKey, libraryCount, integrity, userAgent, today = new Date().toISOString() }) {
  return {
    app: 'MultiTree', version: APP_VERSION, runtime: RUNTIME, generatedAt: today,
    environment: preview ? 'local-preview' : (environment || 'unknown'), module: moduleKey || 'unknown',
    savedTreeCount: Number.isInteger(libraryCount) ? libraryCount : null,
    integrity: integrity?.state === 'ok' ? { fields: integrity.result.fields, templates: integrity.result.templates, action: integrity.result.action, review: integrity.result.review, ok: integrity.result.ok } : null,
    overall: overallStatus(items),
    checks: items.map(i => ({ check: i.key, status: i.status })),
    browser: typeof userAgent === 'string' ? userAgent.slice(0, 160) : null
  };
}
