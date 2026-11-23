// Storage formats for MultiTree trees (v0.7).
//
// In memory the app always works with the full v1 configuration produced by
// prepareConfig(): {version:1, tierLabels, tree, allowedPathKeys, pathLabels}.
// In Forge KVS only the compact tree is stored; derived data is rebuilt on read.
// The Jira field context configuration holds a small v2 pointer to the KVS key.
import { prepareConfig, MAX_STORED_BYTES } from './config.js';

export const FIELD_PREFIX = 'mcms-field:';
export const POINTER_MAX_BYTES = 20000;
const bytes = value => new TextEncoder().encode(JSON.stringify(value)).length;

export function fieldKey(fieldId, contextId) {
  if (typeof fieldId !== 'string' || !/^customfield_\d+$/.test(fieldId)) throw new Error('Missing field context.');
  if (contextId == null || !/^\d+$/.test(String(contextId))) throw new Error('Missing field context.');
  return `${FIELD_PREFIX}${fieldId}:${contextId}`;
}

// Compact node: {id, label, active?:false, children?:[...]} — empty children omitted.
function compactNodes(nodes) {
  return nodes.map(n => {
    const out = { id: n.id, label: n.label };
    if (n.active === false) out.active = false;
    if (n.children?.length) out.children = compactNodes(n.children);
    return out;
  });
}
export function compactTree(configuration) {
  const config = prepareConfig(configuration);
  const compact = { version: 2, tierLabels: config.tierLabels, tree: compactNodes(config.tree) };
  if (bytes(compact) > MAX_STORED_BYTES) throw new Error(`Hierarchy is too large to store. Keep it below ${Math.round(MAX_STORED_BYTES / 1000)} KB.`);
  return compact;
}
// Accepts a compact v2 tree, or a legacy full v1 configuration.
export function expandTree(stored) {
  if (stored?.version === 1) return prepareConfig(stored);
  if (stored?.version !== 2 || !Array.isArray(stored.tree)) throw new Error('Stored hierarchy has an unsupported format.');
  return prepareConfig({ version: 1, tierLabels: stored.tierLabels, tree: stored.tree });
}

export const isPointer = saved => saved?.version === 2 && typeof saved.key === 'string';

// Small field-context configuration. allowedPathKeys is included only while it
// keeps the pointer under 20 KB; the validation expression then also checks membership.
export function buildPointer(configuration, key, revision) {
  const pointer = { version: 2, key, revision, tierLabels: [...configuration.tierLabels] };
  const withKeys = { ...pointer, allowedPathKeys: configuration.allowedPathKeys };
  return bytes(withKeys) <= POINTER_MAX_BYTES ? withKeys : pointer;
}

export function storedBytes(configuration) { return bytes(compactTree(configuration)); }
