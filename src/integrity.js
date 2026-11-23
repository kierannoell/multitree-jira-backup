// Integrity scan for the Status & maintenance tab. Read-only: it never changes data.
// Checks every stored field hierarchy and template, the Jira field links and save history.
import { MAX_NODES, MAX_STORED_BYTES } from './config.js';
import { expandTree, isPointer } from './storage.js';
import { indexKey, versionKey } from './history.js';
export const MAX_SCANNED_FIELDS = 200;
const bytes = v => new TextEncoder().encode(JSON.stringify(v)).length;
const OK = 'ok', REVIEW = 'review', ACTION = 'action';

async function historyFindings(store, kind, id, revision, add, label) {
  const index = await store.get(indexKey(kind, id));
  if (!index?.entries?.length) { add(REVIEW, label, 'No save history yet. It starts with the next save.'); return; }
  if (!index.entries.some(e => e.revision === revision)) add(REVIEW, label, `Save history does not include the current version ${revision}. Save once to record it.`);
  for (const e of index.entries) if (!(await store.get(versionKey(kind, id, e.revision)))) { add(REVIEW, label, `History entry for version ${e.revision} is missing its data. Restoring that version is not possible.`); break; }
}

// deps: store (get), listEntries(prefix) -> [{key,value}], readContextConfig({fieldId,contextId}) -> saved|null (throws on HTTP error)
export async function runIntegrityScan({ store, listEntries, readContextConfig, now = () => new Date().toISOString() }) {
  const findings = [];
  const fieldEntries = (await listEntries('mcms-field:')).filter(e => !e.key.endsWith(':lock'));
  const templateEntries = (await listEntries('mcms-template:')).filter(e => !e.key.endsWith(':lock'));
  for (const { key, value: record } of fieldEntries.slice(0, MAX_SCANNED_FIELDS)) {
    const [, fieldId, contextId] = key.split(':');
    const label = `Field ${fieldId}, context ${contextId}`;
    const add = (status, title, detail) => findings.push({ scope: 'field', id: `${fieldId}:${contextId}`, status, title, detail });
    const before = findings.length;
    let config;
    try { config = expandTree(record.tree); }
    catch (e) { add(ACTION, label, `Stored hierarchy cannot be read: ${e.message} Restore a version from history in the field configuration.`); continue; }
    const size = bytes(record.tree), count = config.allowedPathKeys.length;
    if (size > MAX_STORED_BYTES * 0.8) add(REVIEW, label, `Stored tree is ${Math.round(size / 1000)} KB of the ${MAX_STORED_BYTES / 1000} KB limit.`);
    if (count > MAX_NODES * 0.8) add(REVIEW, label, `${count} of ${MAX_NODES} options used.`);
    let saved;
    try { saved = await readContextConfig({ fieldId, contextId }); }
    catch (e) { add(REVIEW, label, `Jira did not return this context (${e.message}). If the context was deleted, the stored tree is unused and can be ignored.`); saved = undefined; }
    if (saved === null) add(REVIEW, label, 'Jira has no configuration for this context. Open the field configuration and select Save hierarchy to link it.');
    else if (saved !== undefined && !isPointer(saved)) add(REVIEW, label, 'Jira still holds the older built-in configuration. Open the field configuration and select Save hierarchy to finish moving it to app storage.');
    else if (saved && saved.key !== key) add(ACTION, label, 'Jira links this context to a different stored tree. Open the field configuration and select Save hierarchy.');
    else if (saved && saved.revision < record.revision) add(REVIEW, label, `Jira’s link is at version ${saved.revision} but storage holds version ${record.revision}. Open the field configuration and select Save hierarchy.`);
    else if (saved && saved.revision > record.revision) add(ACTION, label, `Jira’s link expects version ${saved.revision} but storage holds version ${record.revision}. Restore the latest version from history.`);
    else if (saved?.allowedPathKeys && saved.allowedPathKeys.join('|') !== config.allowedPathKeys.join('|')) add(REVIEW, label, 'The option list Jira validates against differs from storage. Open the field configuration and select Save hierarchy.');
    await historyFindings(store, 'field', `${fieldId}:${contextId}`, record.revision, add, label);
    if (findings.length === before) add(OK, label, `Version ${record.revision}, ${count} options, ${Math.round(size / 1000)} KB. Jira link and history match.`);
  }
  if (fieldEntries.length > MAX_SCANNED_FIELDS) findings.push({ scope: 'field', id: '*', status: REVIEW, title: 'Scan limit', detail: `Only the first ${MAX_SCANNED_FIELDS} of ${fieldEntries.length} field contexts were scanned.` });
  for (const { value: record } of templateEntries) {
    const label = `Template “${record?.name || record?.id}”`;
    const add = (status, title, detail) => findings.push({ scope: 'template', id: record?.id, status, title, detail });
    const before = findings.length;
    try { expandTree(record.tree || record.configuration); }
    catch (e) { add(ACTION, label, `Stored template cannot be read: ${e.message} Restore a version from its history.`); continue; }
    if (!record.tree) add(REVIEW, label, 'Saved before v0.7. Open and save it once to convert it to compact storage and start its history.');
    else await historyFindings(store, 'template', record.id, record.revision, add, label);
    if (findings.length === before) add(OK, label, `Version ${record.revision}${record.archived ? ', archived' : ''}. History matches.`);
  }
  const count = s => findings.filter(f => f.status === s).length;
  return { at: now(), fields: fieldEntries.length, templates: templateEntries.length, ok: count(OK), review: count(REVIEW), action: count(ACTION),
    findings: findings.sort((a, b) => ({ action: 0, review: 1, ok: 2 }[a.status] - { action: 0, review: 1, ok: 2 }[b.status])) };
}
