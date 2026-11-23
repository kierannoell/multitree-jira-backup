import { tree, enumeratePaths } from './model.js';
export const MAX_NODES = 1500;
// Compact tree stored in Forge KVS (limit 240 KiB per value); keep headroom.
export const MAX_STORED_BYTES = 200000;
export const MAX_CSV_BYTES = 1000000;
export const MAX_CSV_ROWS = 3000;
const CSV_NAME_HEADERS = Array.from({length:5},(_,i)=>`tier${i+1}_name`);
export const CSV_HEADERS = Array.from({length:5},(_,i)=>[`tier${i+1}_id`,`tier${i+1}_label`]).flat();
const clone = value => JSON.parse(JSON.stringify(value));
export function defaultConfig() {
  return prepareConfig({version:1, tierLabels:['Portfolio','Function','Subfunction'], tree:clone(tree)});
}
export function prepareConfig(input, previous) {
  if (input?.version !== 1 || !Array.isArray(input.tierLabels) || input.tierLabels.length < 1 || input.tierLabels.length > 5 ||
      input.tierLabels.some(label => typeof label !== 'string' || !label.trim() || label.length > 60)) throw new Error('Enter one to five tier names (up to 60 characters each).');
  let count=0;
  function inspect(nodes,depth=1) {
    if (!Array.isArray(nodes)) throw new Error('Invalid hierarchy.');
    const seen=new Set();
    return nodes.map(node=>{
      if (++count > MAX_NODES || depth > input.tierLabels.length) throw new Error(`Hierarchy supports ${MAX_NODES} options and up to five named tiers.`);
      if (typeof node.id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(node.id)) throw new Error('Option IDs must be 1–64 letters, numbers, dashes or underscores.');
      if (seen.has(node.id)) throw new Error(`Duplicate option ID under the same parent: ${node.id}`);
      seen.add(node.id);
      if (typeof node.label !== 'string' || !node.label.trim() || node.label.length > 120 || /[\x00-\x1f]/.test(node.label)) throw new Error('Option labels must contain 1–120 characters without line breaks.');
      return {id:node.id,label:node.label.trim(),...(node.active === false ? {active:false} : {}),children:inspect(node.children || [],depth+1)};
    });
  }
  const hierarchy=inspect(input.tree);
  const paths=enumeratePaths(hierarchy);
  if (!paths.length) throw new Error('Add at least one option before saving.');
  const allowedPathKeys=paths.map(path=>path.map(n=>n.id).join('/'));
  if (previous) {
    const old=enumeratePaths(previous.tree).map(path=>path.map(n=>n.id).join('/'));
    if (old.some(key=>!allowedPathKeys.includes(key))) throw new Error('Existing IDs and parent paths cannot be removed or moved. Add options or rename labels instead.');
  }
  const pathLabels=Object.fromEntries(paths.map(path=>[path.map(n=>n.id).join('/'),path.map(n=>n.label).join(' → ')]));
  const config={version:1,tierLabels:input.tierLabels.map(s=>s.trim()),tree:hierarchy,allowedPathKeys,pathLabels};
  // Size of what is persisted (compact tree, see storage.js), not of derived lookups.
  if (new TextEncoder().encode(JSON.stringify({version:2,tierLabels:config.tierLabels,tree:hierarchy})).length > MAX_STORED_BYTES) throw new Error(`Hierarchy is too large. Keep it below ${MAX_STORED_BYTES/1000} KB.`);
  return config;
}
export function parseCsv(text) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > MAX_CSV_BYTES) throw new Error(`Choose a CSV file smaller than ${MAX_CSV_BYTES/1000000} MB.`);
  text=text.replace(/^\uFEFF/,'');
  const rows=[];let row=[],cell='',quoted=false,afterQuote=false;
  for(let i=0;i<=text.length;i++) {
    const c=text[i];
    if(quoted) {
      if(c===undefined) throw new Error('CSV has an unclosed quoted value.');
      if(c==='"') { if(text[i+1]==='"') {cell+='"';i++;} else {quoted=false;afterQuote=true;} }
      else cell+=c;
      continue;
    }
    if(c==='"') {if(cell || afterQuote) throw new Error('Unexpected quote in CSV.');quoted=true;continue;}
    if(c===',' || c==='\n' || c==='\r' || c===undefined) {
      row.push(cell.trim());cell='';afterQuote=false;
      if(c!==',') {if(row.some(Boolean)) rows.push(row);row=[];if(c==='\r' && text[i+1]==='\n') i++;}
    } else {if(afterQuote && !/\s/.test(c)) throw new Error('Unexpected text after a quoted CSV value.');if(!afterQuote)cell+=c;}
    if(rows.length>MAX_CSV_ROWS+1) throw new Error(`CSV supports up to ${MAX_CSV_ROWS.toLocaleString('en-AU')} data rows.`);
  }
  if(rows.length<2) throw new Error('CSV needs a header row and at least one data row.');
  const headers=rows.shift();
  if(new Set(headers).size!==headers.length || headers.some(h=>![...CSV_HEADERS,...CSV_NAME_HEADERS].includes(h)) || !headers.includes('tier1_label')) throw new Error('Use the supplied template headers, including tier1_label.');
  return rows.map((row,index)=>{
    if(row.length!==headers.length) throw new Error(`CSV row ${index+2}: expected ${headers.length} columns, found ${row.length}.`);
    return Object.fromEntries(headers.map((header,i)=>[header,row[i]]));
  });
}
const slug = label => label.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,54) || 'option';
export function mergeCsv(text, base, mode = 'merge') {
  if (!['merge','replace'].includes(mode)) throw new Error('Choose add or replace import mode.');
  const draft=clone(base);let deepest=draft.tierLabels.length;const changes=[];const definitions=new Map();
  const incoming=parseCsv(text);
  const tierNames=new Map();
  for(const row of incoming) for(let tier=1;tier<=5;tier++) {
    const name=(row[`tier${tier}_name`] || '').trim();
    if(!name) continue;
    if(name.length>60 || /[\u0000-\u001f\u007f]/.test(name)) throw new Error(`Tier ${tier} name must be up to 60 characters without control characters.`);
    if(tierNames.has(tier) && tierNames.get(tier)!==name) throw new Error(`Conflicting names for tier ${tier}. Use the same name throughout the CSV.`);
    tierNames.set(tier,name);deepest=Math.max(deepest,tier);
  }
  if(mode==='replace') {
    for(const path of enumeratePaths(draft.tree)) path.at(-1).active=false;
  }
  for(const [index,row] of incoming.entries()) {
    let siblings=draft.tree;let gap=false;const path=[];
    for(let tier=1;tier<=5;tier++) {
      const label=row[`tier${tier}_label`] || '';let id=row[`tier${tier}_id`] || '';
      if(!label) {if(id) throw new Error(`CSV row ${index+2}: tier ${tier} has an ID without a label.`);gap=true;continue;}
      if(gap) throw new Error(`CSV row ${index+2}: tier ${tier} is missing its parent label.`);
      if(!id) {
        const matches=siblings.filter(n=>n.label===label);
        if(matches.length>1) throw new Error(`CSV row ${index+2}: use an ID to distinguish repeated labels.`);
        if(matches.length) id=matches[0].id;
        else {id=slug(label);let suffix=2;while(siblings.some(n=>n.id===id))id=`${slug(label)}-${suffix++}`;}
      }
      let node=siblings.find(n=>n.id===id);
      path.push(id);
      const pathKey=path.join('/');
      if(definitions.has(pathKey) && definitions.get(pathKey)!==label)throw new Error(`CSV row ${index+2}: conflicting labels for ${pathKey}.`);
      definitions.set(pathKey,label);
      if(node) {
        if(node.label!==label) {changes.push(`Rename ${path.join('/')} to ${label}`);node.label=label;}
      } else {node={id,label,children:[]};siblings.push(node);changes.push(`Add ${path.join('/')}: ${label}`);}
      if(node.active===false && mode==='merge')changes.push(`Restore ${path.join('/')}: ${label}`);
      delete node.active;
      siblings=node.children ||= [];deepest=Math.max(deepest,tier);
    }
  }
  if(mode==='replace') {
    for(const path of enumeratePaths(draft.tree)) if(path.at(-1).active===false && !path.slice(0,-1).some(n=>n.active===false)) changes.push(`Remove from new selections: ${path.map(n=>n.label).join(' → ')}`);
  }
  while(draft.tierLabels.length<deepest) draft.tierLabels.push(`Tier ${draft.tierLabels.length+1}`);
  for(const [tier,name] of tierNames) {
    if(draft.tierLabels[tier-1]!==name) changes.push(`Rename tier ${tier}: ${draft.tierLabels[tier-1]} → ${name}`);
    draft.tierLabels[tier-1]=name;
  }
  return {configuration:prepareConfig(draft,base),changes:[...new Set(changes)]};
}
const quote = value => {const text=String(value);const safe=/^\s*[=+@-]/.test(text)?"'"+text:text;return '"'+safe.replace(/"/g,'""')+'"';};
export function exportCsv(config) {
  const headers=[...CSV_HEADERS,...CSV_NAME_HEADERS];
  const rows=enumeratePaths(config.tree).filter(path=>path.every(n=>n.active!==false) && !path.at(-1).children?.some(n=>n.active!==false)).map(path=>CSV_HEADERS.map((_,i)=>{
    const node=path[Math.floor(i/2)];return node ? (i%2 ? node.label : node.id) : '';
  }).concat(CSV_NAME_HEADERS.map((_,i)=>config.tierLabels[i] || '')));
  return [headers,...rows].map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n';
}
export function templateCsv() {
  return [...CSV_HEADERS,...CSV_NAME_HEADERS].join(',')+'\r\n'+['portfolio-a','Portfolio A','product','Product','discovery','Discovery','','','','','Portfolio','Function','Subfunction','',''].map(quote).join(',')+'\r\n'+['portfolio-b','Portfolio B','planning','Planning','capacity','Capacity Planning','','','','','Portfolio','Function','Subfunction','',''].map(quote).join(',')+'\r\n';
}
export function addOption(config,parentKey,label) {
  const draft=clone(config);let nodes=draft.tree;
  if(parentKey) for(const id of parentKey.split('/')) {const node=nodes.find(n=>n.id===id);if(!node)throw new Error('Parent not found.');nodes=node.children;}
  let id=slug(label);let suffix=2;while(nodes.some(n=>n.id===id))id=`${slug(label)}-${suffix++}`;
  nodes.push({id,label,children:[]});
  return prepareConfig(draft,config);
}

export function setOptionActive(config,pathKey,active) {
  const draft=clone(config);let nodes=draft.tree;let node;
  for(const id of pathKey.split('/')) {node=nodes.find(n=>n.id===id);if(!node)throw new Error('Option not found.');nodes=node.children;}
  const visit=n=>{if(active)delete n.active;else n.active=false;for(const child of n.children || [])visit(child);};
  visit(node);return prepareConfig(draft,config);
}
export function activePaths(config) {return enumeratePaths(config.tree).filter(path=>path.every(n=>n.active!==false));}

// Reordering keeps IDs and every parent path unchanged.
export function reorderOption(config,pathKey,beforeKey) {
  const from=pathKey.split('/'),to=beforeKey.split('/');
  if(from.slice(0,-1).join('/')!==to.slice(0,-1).join('/'))throw new Error('Reorder options within the same parent. Moving between parents is not supported.');
  const draft=clone(config);let siblings=draft.tree;
  for(const id of from.slice(0,-1)){const parent=siblings.find(n=>n.id===id);if(!parent)throw new Error('Parent not found.');siblings=parent.children;}
  const source=siblings.findIndex(n=>n.id===from.at(-1)),target=siblings.findIndex(n=>n.id===to.at(-1));
  if(source<0 || target<0 || siblings[source].active===false || siblings[target].active===false)throw new Error('Choose active sibling options.');
  const [node]=siblings.splice(source,1);siblings.splice(siblings.findIndex(n=>n.id===to.at(-1)),0,node);
  return prepareConfig(draft,config);
}
export function moveOption(config,pathKey,direction){
  if(![-1,1].includes(direction))throw new Error('Choose up or down.');
  const parts=pathKey.split('/');let nodes=config.tree;
  for(const id of parts.slice(0,-1)){const parent=nodes.find(n=>n.id===id);if(!parent)throw new Error('Parent not found.');nodes=parent.children;}
  const active=nodes.filter(n=>n.active!==false),index=active.findIndex(n=>n.id===parts.at(-1)),target=active[index+direction];
  if(index<0 || !target)return prepareConfig(config);
  const prefix=parts.slice(0,-1);const targetKey=[...prefix,target.id].join('/');
  return direction<0?reorderOption(config,pathKey,targetKey):reorderOption(config,targetKey,pathKey);
}

// Restore an older version without breaking saved issue values: the old version's
// options, labels, order and tier names come back; any option added since is kept
// but marked removed, so every existing ID and parent path stays valid.
export function restoreVersion(old, current) {
  const draft=clone(prepareConfig(old));
  const cur=prepareConfig(current);
  for(const path of enumeratePaths(cur.tree)){
    let siblings=draft.tree;
    for(const [i,node] of path.entries()){
      let found=siblings.find(n=>n.id===node.id);
      if(!found){found={id:node.id,label:node.label,active:false,children:[]};siblings.push(found);}
      siblings=found.children ||= [];
    }
  }
  while(draft.tierLabels.length<cur.tierLabels.length)draft.tierLabels.push(cur.tierLabels[draft.tierLabels.length]);
  // Children added under a removed parent must also be inactive.
  const settle=(nodes,parentInactive)=>{for(const n of nodes){if(parentInactive)n.active=false;settle(n.children||[],n.active===false);}};
  settle(draft.tree,false);
  return prepareConfig(draft,cur);
}

// Safe-save guard: active options in `before` that `after` would hide from new selections.
export function hiddenByChange(before, after) {
  const active = c => new Map(activePaths(prepareConfig(c)).map(p => [p.map(n => n.id).join('/'), p.map(n => n.label).join(' → ')]));
  const was = active(before), now = active(after);
  return [...was].filter(([key]) => !now.has(key)).map(([key, label]) => ({ key, label }));
}
