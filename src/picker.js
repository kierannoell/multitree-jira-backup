// Builds the options for one tier's picker in the issue editor. Pure, so it is unit and performance tested.
import { optionsAtTier } from './model.js';
const keyOf = path => path.map(n => n.id).join('/');
export const toOption = path => ({ value: keyOf(path), label: path.map(n => n.label).join(' → ') + (path.some(n => n.active === false) ? ' (removed)' : '') });

export function tierPicker(selections, tier, tree) {
  const available = optionsAtTier(selections, tier, tree);
  const options = available.map(toOption);
  let grouped = options;
  if (tier > 1) {
    const groups = new Map();
    available.forEach((path, i) => {
      const heading = path.slice(0, -1).map(n => n.label).join(' → ');
      if (!groups.has(heading)) groups.set(heading, []);
      groups.get(heading).push(options[i]);
    });
    grouped = [...groups].map(([label, opts]) => ({ label, options: opts }));
  }
  const selectedKeys = new Set(selections.filter(p => p.length >= tier).map(p => p.slice(0, tier).join('/')));
  return { options, grouped, value: options.filter(o => selectedKeys.has(o.value)) };
}

// Mirrors the dropdown's built-in type-to-search (case- and accent-insensitive
// substring of "label value"), so tests show what a typed search will find.
const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function dropdownMatches(options, typed) {
  const q = fold(String(typed || '').trim());
  return options.filter(o => !q || fold(`${o.label} ${o.value}`).includes(q));
}
