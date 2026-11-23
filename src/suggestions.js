// JQL search suggestions: show labels, insert permanent IDs.
import { enumeratePaths } from './model.js';
export const MAX_SUGGESTIONS = 50;
const TIER_ALIASES = { Tier1: 1, Tier2: 2, Tier3: 3, Tier4: 4, Tier5: 5 };

// configurations: full v1 configs from every context of the field.
export function buildSuggestions(configurations, searchAlias, query = '') {
  const tier = TIER_ALIASES[searchAlias];
  if (!tier && searchAlias !== 'Branch' && searchAlias !== 'Path') return [];
  const entries = new Map(); // value -> {labels:Set, removed:boolean}
  for (const config of configurations) for (const path of enumeratePaths(config.tree)) {
    if (tier && path.length !== tier) continue;
    const value = tier ? path.at(-1).id : path.map(n => n.id).join('/');
    const label = tier ? path.at(-1).label : path.map(n => n.label).join(' → ');
    const entry = entries.get(value) || { labels: new Set(), removed: true };
    entry.labels.add(label);
    if (path.every(n => n.active !== false)) entry.removed = false;
    entries.set(value, entry);
  }
  const q = String(query || '').trim().toLowerCase().replace(/^"|"$/g, '');
  const scored = [];
  for (const [value, entry] of entries) {
    const label = [...entry.labels].join(' / ') + (entry.removed ? ' (removed)' : '');
    const hay = `${label} ${value}`.toLowerCase();
    if (q && !hay.includes(q)) continue;
    const starts = label.toLowerCase().startsWith(q) || value.toLowerCase().startsWith(q);
    scored.push({ value, label, rank: (starts ? 0 : 1) + (entry.removed ? 2 : 0) });
  }
  scored.sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label));
  return scored.slice(0, MAX_SUGGESTIONS).map(({ value, label }) => ({ value, label }));
}

// Current labels for saved path keys; unknown keys are omitted so the view falls back to the snapshot.
export function currentLabels(configuration, keys) {
  const wanted = new Set((Array.isArray(keys) ? keys : []).filter(k => typeof k === 'string').slice(0, 50));
  const labels = {};
  for (const path of enumeratePaths(configuration.tree)) {
    const key = path.map(n => n.id).join('/');
    if (wanted.has(key)) labels[key] = path.map(n => n.label);
  }
  return labels;
}

// Small time-bound memo for warm function containers. Keyed by storage key + revision,
// so a saved change (new revision) is never served stale.
export function createCache({ ttlMs = 60000, max = 50, now = () => Date.now() } = {}) {
  const items = new Map();
  return {
    async get(key, load) {
      const hit = items.get(key);
      if (hit && now() - hit.at < ttlMs) return hit.value;
      const value = await load();
      items.set(key, { value, at: now() });
      if (items.size > max) items.delete(items.keys().next().value);
      return value;
    },
    clear() { items.clear(); }
  };
}
