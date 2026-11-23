// IDs are permanent. Labels may change without changing path identities.
export const tree = [
  { id: 'digital', label: 'Digital', children: [
    { id: 'product', label: 'Product' }, { id: 'data', label: 'Data & Analytics' }
  ] },
  { id: 'operations', label: 'Operations', children: [
    { id: 'service', label: 'Service Delivery' }, { id: 'planning', label: 'Planning' }
  ] }
];

export function encode(parents, children, hierarchy = tree) {
  if (!Array.isArray(parents) || parents.some(id => !hierarchy.some(p => p.id === id))) {
    throw new Error('Unknown parent selection.');
  }
  const paths = [];
  for (const id of [...new Set(parents)].sort()) {
    const parent = hierarchy.find(p => p.id === id);
    const selected = [...new Set(children[id] || [])].sort();
    if (selected.some(child => !parent.children.some(c => c.id === child))) {
      throw new Error('A child must belong to its selected parent.');
    }
    if (!selected.length) paths.push({ ids: [id], labels: [parent.label] });
    for (const childId of selected) {
      const child = parent.children.find(c => c.id === childId);
      paths.push({ ids: [id, childId], labels: [parent.label, child.label] });
    }
  }
  if (!paths.length) return null;
  return {
    version: 1, paths,
    tier1: [...new Set(paths.map(p => p.ids[0]))],
    tier2: [...new Set(paths.filter(p => p.ids.length === 2).map(p => p.ids[1]))],
    pathKeys: paths.map(p => p.ids.join('/')),
    display: paths.map(p => p.labels.join(' → ')).join('; ')
  };
}

export function decode(value, hierarchy = tree) {
  if (value == null) return { parents: [], children: {} };
  if (value.version !== 1 || !Array.isArray(value.paths)) throw new Error('Unsupported saved value.');
  const parents = [], children = {};
  for (const path of value.paths) {
    if (!Array.isArray(path.ids) || path.ids.length < 1 || path.ids.length > 2) throw new Error('Invalid saved path.');
    const [parentId, childId] = path.ids;
    const parent = hierarchy.find(p => p.id === parentId);
    if (!parent || (path.ids.length === 2 && !parent.children.some(c => c.id === childId))) {
      throw new Error('Saved options are missing from this hierarchy. Editing is blocked to preserve the value.');
    }
    if (!parents.includes(parentId)) parents.push(parentId);
    children[parentId] ||= [];
    if (childId && !children[parentId].includes(childId)) children[parentId].push(childId);
  }
  return { parents, children };
}

export function changeParents(state, parents) {
  return { parents, children: Object.fromEntries(parents.map(id => [id, state.children[id] || []])) };
}

// Third-tier sample data; existing node IDs and saved two-tier values remain valid.
const subfunctions = {
  product: [{ id: 'discovery', label: 'Discovery' }, { id: 'delivery', label: 'Delivery' }],
  data: [{ id: 'reporting', label: 'Reporting' }, { id: 'engineering', label: 'Data Engineering' }],
  service: [{ id: 'support', label: 'Support' }, { id: 'fulfilment', label: 'Fulfilment' }],
  planning: [{ id: 'capacity', label: 'Capacity Planning' }, { id: 'workforce', label: 'Workforce Planning' }]
};
for (const parent of tree) for (const child of parent.children) child.children = subfunctions[child.id];

export function enumeratePaths(hierarchy = tree, prefix = []) {
  return hierarchy.flatMap(node => {
    const path = [...prefix, node];
    return [path, ...enumeratePaths(node.children || [], path)];
  });
}
const keyOf = ids => ids.join('/');
const begins = (path, prefix) => prefix.every((id, index) => path[index] === id);

export function readPaths(value, hierarchy = tree) {
  if (value == null) return [];
  if (value.version !== 1 || !Array.isArray(value.paths) || !value.paths.length) throw new Error('Unsupported saved value.');
  const valid = new Set(enumeratePaths(hierarchy).map(path => keyOf(path.map(n => n.id))));
  const paths = value.paths.map(path => {
    if (!Array.isArray(path.ids) || !valid.has(keyOf(path.ids))) throw new Error('Saved options are missing. Editing is blocked to preserve your data.');
    return [...path.ids];
  });
  return paths;
}

export function writePaths(selections, hierarchy = tree) {
  if (!selections.length) return null;
  if (selections.length > 50) throw new Error('Select up to 50 paths per issue.');
  const lookup = new Map(enumeratePaths(hierarchy).map(path => [keyOf(path.map(n => n.id)), path]));
  const distinct = [...new Set(selections.map(keyOf))].sort();
  const paths = distinct.filter(key => !distinct.some(other => other.startsWith(`${key}/`))).map(key => {
    const nodes = lookup.get(key);
    if (!nodes) throw new Error('Invalid parent-child path.');
    return { ids: nodes.map(n => n.id), labels: nodes.map(n => n.label) };
  });
  const value = { version: 1, paths, pathKeys: paths.map(p => keyOf(p.ids)),
    branchKeys: [...new Set(paths.flatMap(p => p.ids.map((_, i) => keyOf(p.ids.slice(0, i + 1)))))],
    display: paths.map(p => p.labels.join(' → ')).join('; ') };
  for (let tier = 1; tier <= 5; tier++) value[`tier${tier}`] = [...new Set(paths.filter(p => p.ids.length >= tier).map(p => p.ids[tier - 1]))];
  return value;
}

export function optionsAtTier(selections, tier, hierarchy = tree) {
  return enumeratePaths(hierarchy).filter(path => path.length === tier &&
    (path.every(n => n.active !== false) || selections.some(selected => begins(selected, path.map(n => n.id)))) &&
    (tier === 1 || selections.some(selected => begins(selected, path.slice(0, -1).map(n => n.id)))));
}

export function selectTier(selections, tier, chosen, hierarchy = tree) {
  if (chosen.some(path => path.length !== tier)) throw new Error('Invalid tier selection.');
  const available = new Set(optionsAtTier(selections, tier, hierarchy).map(path => keyOf(path.map(n => n.id))));
  if (chosen.some(path => !available.has(keyOf(path)))) throw new Error('Select the parent first.');
  const retained = selections.filter(path => path.length >= tier
    ? chosen.some(prefix => begins(path, prefix))
    : !chosen.some(child => begins(child, path)));
  // Clearing a child selection retains the selected parent.
  if (tier > 1) for (const old of selections) {
    if (old.length >= tier) {
      const parent = old.slice(0, tier - 1);
      if (!retained.some(path => begins(path, parent)) && !chosen.some(path => begins(path, parent))) retained.push(parent);
    }
  }
  for (const path of chosen) if (!retained.some(existing => begins(existing, path))) retained.push(path);
  return retained;
}
