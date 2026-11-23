// In-app troubleshooting centre (MultiTree Manager → Help). Admin-facing summaries of the developer playbooks.
export const GUIDES = [
  { id: 'field-load', title: 'The field will not load or edit', audience: 'admin',
    symptoms: ['"Saved options are missing. Editing is blocked to preserve your data."', '"The hierarchy for this field is missing from app storage."', 'A spinner that never finishes.'],
    steps: ['Run the integrity scan (Status & maintenance) and read the finding for that field.', '"Saved options are missing": open the field\'s context configuration → Version history → load the last version that had the option → Save hierarchy.', '"Missing from app storage": open the field\'s context configuration → Restore from backup file (or import the latest CSV) → Save hierarchy.', 'Still failing: copy the diagnostics and contact the developers (playbook PB5).'] },
  { id: 'wont-save', title: 'Selections will not save', audience: 'admin',
    symptoms: ['"Invalid MultiTree selection. Select children only under their own parent."', '"We created your … but couldn\'t save the value of the … field" after Create.'],
    steps: ['Check Status & maintenance shows version 0.7.2 or later (the Create dialog fix).', 'Try the same selection on the work item page after creating it.', 'If every save fails, open the field\'s context configuration and select Save hierarchy once.', 'Still failing: contact the developers (playbooks PB6 and PB7).'] },
  { id: 'restore-tree', title: 'Restore a damaged or badly edited hierarchy', audience: 'admin',
    symptoms: ['Options missing, renamed or reordered by mistake.', 'Integrity scan: "Stored hierarchy cannot be read".'],
    steps: ['Open the field\'s context configuration → Version history → Load into draft on the last good version → Save hierarchy.', 'No usable history: Restore from backup file, or import the latest CSV with "Replace active options".', 'Options added since the restored version are kept but hidden, so no work item breaks.'] },
  { id: 'filters-empty', title: 'Searches, quick filters or swimlanes return nothing', audience: 'admin',
    symptoms: ['A quick filter or swimlane is empty although work is tagged.', 'JQL error "Field … does not exist".'],
    steps: ['Was the field renamed? Queries use the field name, for example "University Area.Tier1". Rename it back, or update quick filters, swimlanes, filters and dashboards.', 'Check the option ID by typing "<field>.Tier1" = in search and choosing from the suggestions.', 'Check the work items really have the field filled in.'] },
  { id: 'backup', title: 'Back up hierarchies', audience: 'admin',
    symptoms: ['Home shows "Last backup: never" or older than 90 days.'],
    steps: ['MultiTree Manager → Home → Download backup. Keep the file with the team documentation.', 'The backup holds every field hierarchy and template. It does not hold values on work items; those stay in Jira.', 'To restore one field: its context configuration → Restore from backup file → review → Save hierarchy.'] },
  { id: 'limits', title: 'A hierarchy is near its size limit', audience: 'admin',
    symptoms: ['Integrity scan: "… KB of the 200 KB limit" or "… of 1500 options used".', '"Hierarchy is too large" when saving.'],
    steps: ['Hidden (removed) options still count. Plan with the developers whether to archive old branches or split the tree (playbook PB10).'] },
  { id: 'runtime', title: 'Runtime end of life warning', audience: 'developer',
    symptoms: ['Status & maintenance → Forge runtime shows Review recommended or Action required.'],
    steps: ['Developers follow playbook PB1: update the runtime in the manifest script, test, deploy to development, then production.'] },
  { id: 'release', title: 'Recover from a bad release', audience: 'developer',
    symptoms: ['Errors start straight after a deploy.'],
    steps: ['Developers follow playbook PB13: deploy the previous git tag after npm run verify. Never deploy a version older than 0.7.0.'] }
];
export const ESCALATION = [
  ['Tree content and options', 'Business owner of the tree'],
  ['Errors, deploys and code', 'CPT development team (developer playbooks)'],
  ['Site approvals and permissions', 'Jira site admin'],
  ['Atlassian outage', 'https://status.developer.atlassian.com']
];
const fold = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function searchGuides(query, guides = GUIDES) {
  const words = fold(query || '').split(/\s+/).filter(Boolean);
  if (!words.length) return guides;
  return guides.filter(g => { const hay = fold([g.title, ...g.symptoms, ...g.steps].join(' ')); return words.every(w => hay.includes(w)); });
}
