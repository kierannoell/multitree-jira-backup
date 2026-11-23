// Forge function for JQL search suggestions (manifest: searchSuggestions.function).
// Jira calls it as the app (asUser is not available here) with {fieldId, searchAlias, query, ...}.
import { asApp, assumeTrustedRoute } from '@forge/api';
import { kvs } from '@forge/kvs';
import { resolveSaved } from './field-store.js';
import { buildSuggestions, createCache } from './suggestions.js';
const cache = createCache({ ttlMs: 60000 });
const MAX_CONTEXTS = 500;

async function allConfigurations(fieldId) {
  const saved = [];
  let startAt = 0, isLast = false;
  while (!isLast && saved.length < MAX_CONTEXTS) {
    const response = await asApp().requestJira(assumeTrustedRoute(`/rest/api/3/app/field/${fieldId}/context/configuration?startAt=${startAt}&maxResults=100`));
    if (!response.ok) throw new Error(`Could not load field configurations (HTTP ${response.status}).`);
    const page = await response.json();
    const values = Array.isArray(page.values) ? page.values : [];
    saved.push(...values.map(v => v.configuration ?? null));
    isLast = page.isLast !== false || !values.length;
    startAt += values.length;
  }
  const configs = [];
  for (const entry of saved) {
    try { configs.push((await resolveSaved(kvs, fieldId, entry)).configuration); }
    catch (e) { console.warn(`MultiTree suggestions skipped a context: ${e.message}`); }
  }
  return configs;
}

export async function handler({ fieldId, searchAlias, query } = {}) {
  if (typeof fieldId !== 'string' || !/^customfield_\d+$/.test(fieldId)) return [];
  try {
    const configs = await cache.get(fieldId, () => allConfigurations(fieldId));
    return buildSuggestions(configs, searchAlias, query);
  } catch (e) {
    console.error(`MultiTree suggestions failed: ${e.message}`);
    return [];
  }
}
