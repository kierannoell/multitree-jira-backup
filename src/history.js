// Save history: the last 20 versions of each field context and template.
// One KVS key per version (each tree can be up to 200 KB) plus a small index.
import { expandTree } from './storage.js';
export const HISTORY_LIMIT = 20;
export const HISTORY_PREFIX = 'mcms-history:';
const KINDS = ['field', 'template'];
function checkId(kind, id) {
  if (!KINDS.includes(kind)) throw new Error('Unknown history type.');
  if (typeof id !== 'string' || !/^[-a-zA-Z0-9_:]{1,120}$/.test(id)) throw new Error('Invalid history ID.');
}
export const indexKey = (kind, id) => { checkId(kind, id); return `mcms-history-index:${kind}:${id}`; };
export const versionKey = (kind, id, revision) => { checkId(kind, id); return `${HISTORY_PREFIX}${kind}:${id}:${String(revision).padStart(8, '0')}`; };
const countActive = tree => { let n = 0; const visit = nodes => { for (const x of nodes || []) { if (x.active !== false) n++; visit(x.children); } }; visit(tree?.tree); return n; };

export function createHistory({ store }) {
  return {
    // Call inside the record's write lock so index updates cannot interleave.
    async record({ kind, id, record, note }) {
      const entry = { revision: record.revision, savedAt: record.updatedAt || null, savedBy: record.updatedBy || null,
        optionCount: countActive(record.tree), ...(record.name ? { name: record.name } : {}), ...(note ? { note: String(note).slice(0, 120) } : {}) };
      await store.set(versionKey(kind, id, record.revision), { ...entry, tree: record.tree });
      const index = (await store.get(indexKey(kind, id)))?.entries || [];
      const entries = [entry, ...index.filter(e => e.revision !== record.revision)].sort((a, b) => b.revision - a.revision);
      for (const old of entries.slice(HISTORY_LIMIT)) await store.delete(versionKey(kind, id, old.revision));
      await store.set(indexKey(kind, id), { entries: entries.slice(0, HISTORY_LIMIT) });
    },
    async list({ kind, id }) { return (await store.get(indexKey(kind, id)))?.entries || []; },
    async get({ kind, id, revision }) {
      if (!Number.isInteger(revision) || revision < 0) throw new Error('Choose a saved version.');
      const version = await store.get(versionKey(kind, id, revision));
      if (!version) throw new Error('That version is no longer kept. Only the last 20 versions are stored.');
      const { tree, ...meta } = version;
      return { ...meta, configuration: expandTree(tree) };
    }
  };
}
