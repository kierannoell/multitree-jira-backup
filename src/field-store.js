// Field hierarchies stored in Forge KVS, one key per field context.
// Dependencies are injected so the logic is unit-testable without Forge.
import { defaultConfig, prepareConfig } from './config.js';
import { FIELD_PREFIX, fieldKey, compactTree, expandTree, isPointer, buildPointer } from './storage.js';

const LOCK_SECONDS = 60;

// Lease lock shared by field and template writes. Forge invocations time out
// before the lease expires; an interrupted write is released by TTL.
export async function withLock(store, recordKey, action, busyMessage) {
  try { await store.set(recordKey + ':lock', true, { keyPolicy: 'FAIL_IF_EXISTS', ttl: { value: LOCK_SECONDS, unit: 'SECONDS' } }); }
  catch { throw new Error(busyMessage || 'Another save is in progress. Wait a moment and try again.'); }
  try { return await action(); } finally { await store.delete(recordKey + ':lock'); }
}

// Resolve the hierarchy for a saved field-context configuration.
// saved: the configuration value Jira holds for the context (null, v1 inline, or v2 pointer).
export async function resolveSaved(store, fieldId, saved) {
  if (saved == null) return { configuration: defaultConfig(), source: 'default', revision: 0 };
  if (isPointer(saved)) {
    if (!saved.key.startsWith(`${FIELD_PREFIX}${fieldId}:`)) throw new Error('This field points to a hierarchy owned by another field. Ask an administrator to open the field configuration and save it again.');
    const record = await store.get(saved.key);
    if (!record) throw new Error('The hierarchy for this field is missing from app storage. Ask a Jira administrator to open the field configuration and restore it from history or re-import the CSV.');
    return { configuration: expandTree(record.tree), source: 'kvs', revision: record.revision, key: saved.key, record };
  }
  return { configuration: prepareConfig(saved), source: 'inline', revision: 0 };
}

export function createFieldStore({ store, assertAdmin, readContextConfig, now, history }) {
  function target(request) {
    const ext = request?.context?.extension || {};
    if (ext.entryPoint !== 'contextConfig') throw new Error('Open the field’s context configuration to change its hierarchy.');
    return { fieldId: ext.fieldId, contextId: String(ext.fieldContextId), key: fieldKey(ext.fieldId, ext.fieldContextId) };
  }
  // What the builder edits: this context's own KVS record when present, otherwise
  // whatever the context currently resolves to (legacy inline v1 or default).
  async function current({ fieldId, contextId, key }) {
    const saved = await readContextConfig({ fieldId, contextId });
    const own = await store.get(key);
    if (own) {
      const pointerCurrent = isPointer(saved) && saved.key === key && saved.revision === own.revision;
      return { configuration: expandTree(own.tree), source: 'kvs', revision: own.revision, record: own, pointerCurrent, saved };
    }
    const resolved = await resolveSaved(store, fieldId, saved);
    return { ...resolved, revision: 0, pointerCurrent: resolved.source === 'default', saved, migrate: resolved.source === 'inline' };
  }
  return {
    current,
    async listHistory(request) { await assertAdmin(request); const t = target(request); return history ? history.list({ kind: 'field', id: `${t.fieldId}:${t.contextId}` }) : []; },
    async getVersion(request) { await assertAdmin(request); const t = target(request); return history.get({ kind: 'field', id: `${t.fieldId}:${t.contextId}`, revision: request.payload?.revision }); },
    async load(request) {
      await assertAdmin(request);
      const t = target(request);
      const c = await current(t);
      return { configuration: c.configuration, revision: c.revision, source: c.source, pointerCurrent: c.pointerCurrent,
        migrate: Boolean(c.migrate), updatedAt: c.record?.updatedAt || null, updatedBy: c.record?.updatedBy || null,
        pointer: c.source === 'kvs' ? buildPointer(c.configuration, t.key, c.revision) : null };
    },
    async save(request) {
      await assertAdmin(request);
      const t = target(request);
      const p = request.payload || {};
      if (!Number.isInteger(p.baseRevision) || p.baseRevision < 0) throw new Error('Reload the page before saving.');
      return withLock(store, t.key, async () => {
        const c = await current(t);
        if (c.revision !== p.baseRevision) throw new Error('Another administrator saved this hierarchy after you opened it. Reload the page before saving; your changes have not been applied. Export your draft first if you need to keep it.');
        const configuration = prepareConfig(p.configuration, c.source === 'default' ? undefined : c.configuration);
        const tree = compactTree(configuration);
        const record = { version: 2, fieldId: t.fieldId, contextId: t.contextId, revision: c.revision + 1, updatedAt: now(), updatedBy: request.context.accountId || null, tree };
        const historyId = `${t.fieldId}:${t.contextId}`;
        // Keep the pre-migration hierarchy as version 0 so the move to app storage is reversible.
        if (history && c.migrate) await history.record({ kind: 'field', id: historyId, record: { revision: 0, updatedAt: null, updatedBy: null, tree: compactTree(c.configuration) }, note: 'Before move to app storage' });
        await store.set(t.key, record);
        if (history) await history.record({ kind: 'field', id: historyId, record, note: p.note });
        return { configuration, revision: record.revision, updatedAt: record.updatedAt, updatedBy: record.updatedBy, pointer: buildPointer(configuration, t.key, record.revision) };
      }, 'This hierarchy is being saved by someone else. Wait a moment, reload and try again.');
    }
  };
}
