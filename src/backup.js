// Full backup of every field hierarchy and template, downloaded by an admin from MultiTree Manager.
// A backup covers hierarchies (the option trees). It does NOT contain values saved on Jira work items;
// those stay in Jira and are covered by Jira's own backups and exports.
import { expandTree } from './storage.js';
export const BACKUP_FORMAT = 'multitree-backup';
export const BACKUP_VERSION = 1;
export const META_KEY = 'mcms-meta:last-backup';

export function buildBackup({ fieldEntries, templateEntries, appVersion, now }) {
  const fields = fieldEntries.filter(e => !e.key.endsWith(':lock')).map(({ key, value }) => {
    const [, fieldId, contextId] = key.split(':');
    return { fieldId, contextId, revision: value.revision, updatedAt: value.updatedAt || null, tree: value.tree };
  });
  const templates = templateEntries.filter(e => !e.key.endsWith(':lock')).map(({ value }) => ({
    id: value.id, name: value.name, revision: value.revision, archived: Boolean(value.archived), updatedAt: value.updatedAt || null,
    tree: value.tree || value.configuration
  }));
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, appVersion, createdAt: now, fields, templates };
}

// Throws a readable error unless the file is a MultiTree backup whose trees can all be read.
export function validateBackup(data) {
  if (!data || data.format !== BACKUP_FORMAT || data.version !== BACKUP_VERSION) throw new Error('This file is not a MultiTree backup.');
  if (!Array.isArray(data.fields) || !Array.isArray(data.templates)) throw new Error('This backup file is incomplete.');
  for (const f of data.fields) expandTree(f.tree);
  for (const t of data.templates) expandTree(t.tree);
  return data;
}
export function findFieldInBackup(data, fieldId, contextId) {
  return validateBackup(data).fields.find(f => f.fieldId === fieldId && String(f.contextId) === String(contextId)) || null;
}

export function createBackupService({ listEntries, store, assertAdmin, appVersion, now }) {
  return {
    async create(request) {
      await assertAdmin(request);
      const backup = buildBackup({ fieldEntries: await listEntries('mcms-field:'), templateEntries: await listEntries('mcms-template:'), appVersion, now: now() });
      await store.set(META_KEY, { at: backup.createdAt, by: request.context?.accountId || null, fields: backup.fields.length, templates: backup.templates.length });
      return backup;
    },
    async status(request) { await assertAdmin(request); return (await store.get(META_KEY)) || null; }
  };
}
