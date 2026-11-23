// Pure helper for the issue view: current labels by ID, falling back to the saved snapshot.
export function displayLines(value, current) {
  if (!value?.paths?.length) return [];
  return value.paths.map(path => {
    const key = path.ids.join('/');
    const live = current?.[key];
    const labels = Array.isArray(live) && live.length === path.ids.length ? live : path.labels;
    return { key, text: labels.join(' → ') };
  });
}
