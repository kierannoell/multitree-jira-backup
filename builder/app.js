let view, invoke, router;
import { GUIDES, ESCALATION, searchGuides } from '../src/help-content.js';
import { validateBackup, findFieldInBackup } from '../src/backup.js';
import { expandTree } from '../src/storage.js';
import { hiddenByChange, restoreVersion, defaultConfig, prepareConfig, mergeCsv, exportCsv, templateCsv, addOption, setOptionActive, activePaths, reorderOption, moveOption, MAX_CSV_BYTES, MAX_CSV_ROWS, MAX_NODES, MAX_STORED_BYTES } from '../src/config.js';
import { summarise } from '../src/tree-library.js';
import { copyTreeToField } from '../src/tree-library.js';
import { enumeratePaths } from '../src/model.js';
import { dashboardItems, overallStatus, diagnostics, STATUS_LABEL, CHANGE_GUIDE, APP_VERSION, RUNTIME, countOf } from '../src/admin-status.js';
const root=document.getElementById('app');
const clone=value=>JSON.parse(JSON.stringify(value));
let historyEntries=null,historyKey='',viewerAccountId='';
const previewHistory=new Map();
let fieldState={revision:0,source:'default',pointerCurrent:true,migrate:false};
let original,draft,pending=null,message='',error=false,busy=false,importMode='merge',addParent=null;
const expanded=new Set();
let integrityState={state:'unchecked'},libraryState={state:'unchecked'},environment='',moduleKey='',tab='hierarchies',copied='';
let backupState={state:'unchecked'},helpQuery='',fieldContext={},pendingHidden=null,confirmHidden=false,lastBackup=null;
const nowLabel=()=>new Date().toLocaleString();
function recordLibrary(list){records=list;libraryError='';libraryState={state:'ok',count:list.filter(r=>!r.archived).length,at:nowLabel()};}
function recordLibraryFailure(e){libraryError=e.message || String(e);libraryState={state:'failed',error:libraryError};}
let managerMode=false,records=[],selectedRecord=null,treeName='',libraryError='',librarySearch='',showArchived=false,dragKey=null,navigation=null;
const isDirty=()=>draft && original && (JSON.stringify(draft)!==JSON.stringify(original) || (managerMode && treeName!==(selectedRecord?.name || '')));
function navigate(action){if(isDirty()){navigation=action;message='You have unsaved changes. Save them or discard them before switching trees.';render();}else action();}
async function fetchRecord(summary){return libraryCall('getTree',{id:summary.id});}
function loadRecord(record){selectedRecord=record;treeName=record.name;original=prepareConfig(record.configuration);draft=clone(original);pending=null;message='';error=false;expanded.clear();for(const n of draft.tree)expanded.add(n.id);render();}
function newTree(){selectedRecord=null;treeName='Untitled tree';original=prepareConfig({version:1,tierLabels:['Tier 1'],tree:[{id:'option',label:'New option',children:[]}]});draft=clone(original);pending=null;message='Name your tree, then add options or import a CSV.';render();}
async function libraryCall(method,payload={}){
  if(!previewMode)return invoke(method,payload);
  const stored=()=>{try{return JSON.parse(localStorage.getItem('mcms-preview-trees') || '[]');}catch{return clone(records);}};
  if(method==='listTrees')return stored().map(summarise);
  if(method==='getTree'){const r=stored().find(x=>x.id===payload.id);if(!r)throw new Error('Tree not found. Refresh the library.');return clone(r);}
  const remember=(k,revision,configuration,name)=>{const list=previewHistory.get(k)||[];list.unshift({revision,savedAt:new Date().toISOString(),savedBy:'preview-user',optionCount:activePaths(configuration).length,name,configuration:clone(configuration)});previewHistory.set(k,list.slice(0,20));};
  if(method==='fieldHistory'||method==='treeHistory')return (previewHistory.get(method==='fieldHistory'?'field':payload.id)||[]).map(({configuration,...e})=>e);
  if(method==='fieldVersion'||method==='treeVersion'){const e=(previewHistory.get(method==='fieldVersion'?'field':payload.id)||[]).find(x=>x.revision===payload.revision);if(!e)throw new Error('That version is no longer kept.');return clone(e);}
  if(method==='integrityScan'){const list=stored();return {at:new Date().toISOString(),fields:0,templates:list.length,action:0,review:list.length?0:1,ok:list.length,
    findings:list.length?list.map(r=>({scope:'template',id:r.id,status:'ok',title:`Template “${r.name}”`,detail:`Version ${r.revision}. History matches.`})):[{scope:'field',id:'*',status:'review',title:'Preview',detail:'Local preview has no field contexts to scan.'}]};}
  if(method==='backupAll'){const list=stored();lastBackup={at:new Date().toISOString(),fields:0,templates:list.length};return {format:'multitree-backup',version:1,appVersion:APP_VERSION,createdAt:lastBackup.at,fields:[],templates:list.map(r=>({id:r.id,name:r.name,revision:r.revision,archived:r.archived,tree:{version:2,tierLabels:r.configuration.tierLabels,tree:r.configuration.tree}}))};}
  if(method==='backupStatus')return lastBackup;
  if(method==='loadFieldTree')return {configuration:defaultConfig(),revision:0,source:'default',pointerCurrent:true,migrate:false};
  if(method==='saveFieldTree'){if(payload.baseRevision!==fieldState.revision)throw new Error('Another administrator saved this hierarchy after you opened it.');remember('field',fieldState.revision+1,payload.configuration);return {configuration:prepareConfig(payload.configuration),revision:fieldState.revision+1,pointer:{version:2,key:'preview',revision:fieldState.revision+1}};}
  if(method==='saveTree'){records=stored();const previous=records.find(r=>r.id===payload.id);const record={id:payload.id || crypto.randomUUID(),name:payload.name,configuration:prepareConfig(payload.configuration),revision:(previous?.revision || 0)+1,archived:false,updatedAt:new Date().toISOString()};remember(record.id,record.revision,record.configuration,record.name);records=records.filter(r=>r.id!==record.id).concat(record);saveLocal(records);return clone(record);}
  records=stored();const record=records.find(r=>r.id===payload.id);record.archived=payload.archived;record.revision++;saveLocal(records);return clone(record);
}
async function refreshLibrary(){try{recordLibrary(await libraryCall('listTrees'));render();}catch(e){recordLibraryFailure(e);render();}}
async function archiveRecord(record){const wasArchived=record.archived;try{busy=true;render();await libraryCall('archiveTree',{id:record.id,revision:record.revision,archived:!record.archived});recordLibrary(await libraryCall('listTrees'));if(selectedRecord?.id===record.id){selectedRecord=null;draft=null;original=null;}message=wasArchived?'Tree restored.':'Tree archived. Field copies are unchanged.';busy=false;render();}catch(e){fail(e);}}
function libraryPanel(){
 const panel=el('section',{class:'card library-panel'},[el('h2',{text:managerMode?'Your reusable trees':'Start from a saved tree'}),el('p',{text:managerMode?'Build templates here, then copy one into any MultiTree field. Editing a template never updates field copies.':'Select a tree to preview, then copy it into this field. The copy is independent; existing issue selections are retained.'})]);
 if(libraryError)panel.append(note(`Tree library unavailable: ${libraryError}. You can still edit this field directly.`,'error'));
 panel.append(el('label',{},['Search saved trees',el('input',{type:'search',value:librarySearch,onChange:e=>{librarySearch=e.target.value;render();}})]));
 panel.append(button('Refresh library',()=>navigate(refreshLibrary)));
 if(managerMode){panel.append(button('+ Create tree',()=>navigate(newTree),true),button(showArchived?'Hide archived':'Show archived',()=>{showArchived=!showArchived;render();}));}
 const visible=records.filter(r=>(!r.archived || (managerMode && showArchived)) && r.name.toLowerCase().includes(librarySearch.toLowerCase()));
 if(!visible.length)panel.append(el('p',{class:'muted',text:'No matching trees. Create a tree in MultiTree Manager to reuse it here.'}));
 for(const record of visible){const row=el('div',{class:'library-item'},[el('div',{},[el('strong',{text:record.name}),el('p',{class:'muted',text:`${record.tierLabels.join(' → ')} · ${record.optionCount} active options${record.archived?' · Archived':''}`})])]);
 if(managerMode){if(!record.archived)row.append(button('Edit',()=>navigate(async()=>{try{loadRecord(await fetchRecord(record));}catch(e){fail(e);}})),button('Duplicate',()=>navigate(async()=>{try{const full=await fetchRecord(record);loadRecord(full);selectedRecord=null;treeName=full.name+' copy';render();}catch(e){fail(e);}})));row.append(button(record.archived?'Restore':'Archive',()=>navigate(()=>archiveRecord(record))));}
 else row.append(button('Preview tree',async()=>{try{const full=await fetchRecord(record);pending={configuration:copyTreeToField(full.configuration,draft),changes:[`Copy ${full.name} into this field. Existing issue values are preserved.`,`Tier names: ${full.configuration.tierLabels.join(' → ')}`,`Active options: ${activePaths(full.configuration).length}`]};message='Review the tree copy before applying it.';error=false;render();}catch(e){fail(e);}}));
 panel.append(row);}
 return panel;
}
// Preview: localhost with ?preview=1, or the self-contained preview build (scripts/build-preview.mjs).
/* global __PREVIEW_BUILD__, __PREVIEW_MANAGER__ */
const previewBuild=typeof __PREVIEW_BUILD__!=='undefined' && __PREVIEW_BUILD__===true;
const previewMode=previewBuild || (new URLSearchParams(location.search).get('preview')==='1' && ['localhost','127.0.0.1'].includes(location.hostname));
const saveLocal=list=>{try{localStorage.setItem('mcms-preview-trees',JSON.stringify(list));}catch{/* preview without storage */}};
function el(tag,attrs={},children=[]) {
  const node=document.createElement(tag);
  for(const [name,value] of Object.entries(attrs)) {
    if(name.startsWith('on')) node.addEventListener(name.slice(2).toLowerCase(),value);
    else if(name==='class')node.className=value;
    else if(name==='text')node.textContent=value;
    else if(name in node)node[name]=value;
    else node.setAttribute(name,value);
  }
  for(const child of [].concat(children))if(child!=null)node.append(typeof child==='string'?document.createTextNode(child):child);
  return node;
}
const button=(text,fn,primary=false)=>el('button',{type:'button',text,class:primary?'primary':'',disabled:busy,onClick:fn});
const note=(text,kind='')=>el('div',{class:`notice ${kind}`,role:kind==='error'?'alert':'status',text});
function fail(e){message=e.message || String(e);error=true;busy=false;render();}
function download(name,text){const url=URL.createObjectURL(new Blob(['\uFEFF'+text],{type:'text/csv;charset=utf-8'}));const a=el('a',{href:url,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function invalidate(){pending=null;message='Unsaved changes';error=false;}
function updateTierCount(count){try {const next=clone(draft);while(next.tierLabels.length<count)next.tierLabels.push(`Tier ${next.tierLabels.length+1}`);next.tierLabels.length=count;draft=prepareConfig(next,original);invalidate();render();}catch(e){fail(e);}}
function updateLabel(path,label){try {let nodes=draft.tree;let node;for(const id of path){node=nodes.find(n=>n.id===id);nodes=node.children;}const before=node.label;node.label=label;try{prepareConfig(draft,original);}catch(e){node.label=before;throw e;}invalidate();}catch(e){fail(e);}}
async function importFile(event){try {const file=event.target.files?.[0];if(!file)return;if(file.size>MAX_CSV_BYTES)throw new Error(`CSV must be smaller than ${MAX_CSV_BYTES/1000000} MB.`);if(!/\.csv$/i.test(file.name))throw new Error('Choose a .csv file.');pending=mergeCsv(await file.text(),draft,importMode);message=`Preview ready: ${pending.changes.length} changes. Nothing has been saved.`;error=false;render();}catch(e){pending=null;fail(e);}}
async function save(){try {
  busy=true;message='Checking and saving…';error=false;render();
  const next=prepareConfig(draft,original);
  // Safe-save guard: never hide active options without an explicit confirmation.
  const hidden=original?hiddenByChange(original,next):[];
  if(hidden.length && !confirmHidden){pendingHidden=hidden;busy=false;message='';render();return;}
  confirmHidden=false;pendingHidden=null;
  if(managerMode && libraryState.state!=='ok')throw new Error('The tree library has not loaded, so saving is blocked to protect your templates. Select Refresh library, then save again.');
  if(managerMode){const record=await libraryCall('saveTree',{id:selectedRecord?.id,revision:selectedRecord?.revision,name:treeName,configuration:next});recordLibrary(await libraryCall('listTrees'));selectedRecord=record;treeName=record.name;original=clone(next);draft=clone(next);historyEntries=null;historyKey='';message='Tree template saved. Existing field copies are unchanged.';busy=false;render();return;}
  // 1. The resolver checks admin permission, locks the record and compares revisions.
  const result=await call('saveFieldTree',{configuration:next,baseRevision:fieldState.revision});
  fieldState={...fieldState,revision:result.revision,source:'kvs',migrate:false,pointerCurrent:false,updatedAt:result.updatedAt,updatedBy:result.updatedBy};
  original=clone(result.configuration);draft=clone(result.configuration);
  // 2. Jira stores only the small pointer in the field context.
  try{if(!previewMode)await view.submit({configuration:result.pointer});fieldState.pointerCurrent=true;}
  catch(e){throw new Error(`The hierarchy was saved to app storage (version ${result.revision}), but Jira did not accept the field link: ${e.message || e}. Select Save hierarchy again to finish.`);}
  historyEntries=null;historyKey='';message='Hierarchy saved. Refresh an issue to use the new options.';busy=false;render();
}catch(e){fail(e);}}
const call=(method,payload)=>previewMode?libraryCall(method,payload):invoke(method,payload);
function currentHistoryKey(){return managerMode?(selectedRecord?.id||''):'field';}
async function loadHistory(){try{historyKey=currentHistoryKey();historyEntries=null;render();
  historyEntries=managerMode?await call('treeHistory',{id:selectedRecord.id}):await call('fieldHistory',{});render();}catch(e){historyEntries=[];fail(e);}}
async function loadVersion(entry){try{
  const version=managerMode?await call('treeVersion',{id:selectedRecord.id,revision:entry.revision}):await call('fieldVersion',{revision:entry.revision});
  draft=restoreVersion(version.configuration,original);pending=null;
  message=`Version ${entry.revision} loaded into the draft. Review it, then select ${managerMode?'Save tree template':'Save hierarchy'} to make it current. Options added after that version are kept under Removed options so existing issue values stay valid.`;error=false;render();
}catch(e){fail(e);}}
const who=id=>!id?'unknown':id===viewerAccountId?'you':'another administrator';
function historyPanel(){
  const panel=el('details',{class:'card history',open:historyEntries!==null && historyKey===currentHistoryKey(),onToggle:e=>{if(e.target.open && (historyEntries===null || historyKey!==currentHistoryKey()))loadHistory();}},[el('summary',{text:'Version history (last 20 saves)'})]);
  if(historyKey!==currentHistoryKey() || historyEntries===null){panel.append(el('p',{class:'muted',text:'Loading…'}));return panel;}
  if(!historyEntries.length){panel.append(el('p',{class:'muted',text:'No saved versions yet. Each save from now on is kept here.'}));return panel;}
  panel.append(el('p',{class:'muted',text:'Loading a version puts it in your draft only. Nothing changes until you save.'}));
  const list=el('ol',{class:'history-list',reversed:true});
  for(const entry of historyEntries){
    const when=entry.savedAt?new Date(entry.savedAt).toLocaleString():'before app storage';
    const by=who(entry.savedBy);
    const profile=entry.savedBy && entry.savedBy!==viewerAccountId && router?el('a',{href:'#',text:'view profile',onClick:e=>{e.preventDefault();router.open(`/jira/people/${encodeURIComponent(entry.savedBy)}`);}}):null;
    list.append(el('li',{class:'history-item'},[el('div',{},[el('strong',{text:`Version ${entry.revision}`}),el('span',{class:'muted',text:` · ${when} · saved by ${by}`}),profile?' (':null,profile,profile?')':null,
      el('div',{class:'muted',text:`${entry.optionCount} active options${entry.name?` · “${entry.name}”`:''}${entry.note?` · ${entry.note}`:''}`})]),
      entry===historyEntries[0]&&!isDirty()?el('span',{class:'pill',text:'Current'}):button('Load into draft',()=>loadVersion(entry))]));
  }
  panel.append(list);return panel;
}
async function runScan(){try{busy=true;integrityState={...integrityState,running:true};render();
  const result=await call('integrityScan',{});integrityState={state:'ok',at:nowLabel(),result};busy=false;render();}
  catch(e){integrityState={state:'failed',error:e.message||String(e)};busy=false;render();}}
function downloadJson(name,data){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,1)],{type:'application/json'}));const a=el('a',{href:url,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function loadBackupStatus(){try{const s=await call('backupStatus',{});backupState=s?{state:'ok',...s}:{state:'none'};}catch{backupState={state:'unchecked'};}}
async function downloadBackup(){try{busy=true;render();const data=await call('backupAll',{});downloadJson(`multitree-backup-${data.createdAt.slice(0,10)}.json`,data);await loadBackupStatus();busy=false;message=`Backup downloaded: ${countOf(data.fields.length,'field context')} and ${countOf(data.templates.length,'template')}. Keep the file with the team documentation.`;error=false;render();}catch(e){fail(e);}}
async function restoreFromFile(event){try{const file=event.target.files?.[0];if(!file)return;if(file.size>20000000)throw new Error('Backup file is too large.');
  const data=JSON.parse(await file.text());const entry=findFieldInBackup(data,fieldContext.fieldId,fieldContext.contextId);
  if(!entry)throw new Error(`This backup (${data.createdAt?.slice(0,10)||'undated'}) has no copy of this field context. It contains ${countOf(data.fields.length,'field context')}.`);
  draft=restoreVersion(expandTree(entry.tree),original);pending=null;
  message=`Backup from ${data.createdAt.slice(0,10)} (version ${entry.revision}) loaded into the draft. Review it, then select Save hierarchy. Options added since then are kept but hidden.`;error=false;render();
}catch(e){fail(e.name==='SyntaxError'?new Error('This file is not a MultiTree backup.'):e);}}
function homePanel(items,overall){
  const find=k=>items.find(i=>i.key===k);
  const card=(title,status,text,action)=>el('div',{class:`status-card status-${status}`},[el('div',{class:'status-head'},[el('strong',{text:title}),el('span',{class:'badge',text:STATUS_LABEL[status]})]),el('p',{text}),action||null]);
  const panel=el('section',{class:'card'},[el('h2',{text:'Home'}),el('p',{class:'muted',text:`MultiTree ${APP_VERSION}. Administration and maintenance for MultiTree fields.`})]);
  const integ=find('integrity'),backup=find('backup');
  panel.append(el('div',{class:'status-grid'},[
    card('App health',overall,overall==='ok'?'All checks with evidence are up to date.':'Open Status & maintenance for details.',button('Open Status & maintenance',()=>{tab='status';render();})),
    card('Integrity',integ.status,integ.detail,button('Run integrity scan',async()=>{await runScan();})),
    card('Last backup',backup.status,backup.detail,button(busy?'Working…':'Download backup',downloadBackup,true))]));
  panel.append(el('h3',{text:'Support & maintenance'}));
  const quick=el('div',{class:'status-grid'});
  for(const g of GUIDES.filter(x=>x.audience==='admin').slice(0,4))quick.append(el('div',{class:'status-card'},[el('strong',{text:g.title}),el('p',{class:'muted',text:g.symptoms[0]}),button('Open guide',()=>{tab='help';helpQuery=g.title;render();})]));
  panel.append(quick,el('p',{class:'muted',text:'Backups hold hierarchies and templates, not the values on work items (those stay in Jira).'}));
  return panel;
}
function helpPanel(){
  const panel=el('section',{class:'card'},[el('h2',{text:'Help & troubleshooting'}),el('p',{class:'muted',text:'Search by what you see, for example "missing", "save" or "filter". Developer steps are in the Developer playbooks.'})]);
  // Results update as you type; only the results list is redrawn so the search box keeps focus.
  const results=el('div',{class:'help-results','aria-live':'polite'});
  const fill=()=>{const found=searchGuides(helpQuery);results.replaceChildren(...(found.length?[]:[note('No guide matches. Try fewer words, or copy the diagnostics (Status & maintenance) and contact the developers.')]),
    ...found.map(g=>el('details',{class:'option-node',open:found.length<=2},[el('summary',{},[el('span',{class:'node-title',text:g.title}),el('span',{class:'pill',text:g.audience==='admin'?'Jira admin':'Developer'})]),
      el('div',{class:'node-content'},[el('strong',{text:'You may see'}),el('ul',{},g.symptoms.map(t=>el('li',{text:t}))),el('strong',{text:'What to do'}),el('ol',{},g.steps.map(t=>el('li',{text:t})))])])));};
  panel.append(el('label',{},['Search guides',el('input',{type:'search',value:helpQuery,onInput:e=>{helpQuery=e.target.value;fill();}})]));
  fill();panel.append(results);
  panel.append(el('h3',{text:'Who to contact'}),el('table',{},[el('tbody',{},ESCALATION.map(([a,b])=>el('tr',{},[el('td',{text:a}),el('td',{text:b})])))]));
  return panel;
}
function statusCard(item){return el('div',{class:`status-card status-${item.status}`},[el('div',{class:'status-head'},[el('strong',{text:item.title}),el('span',{class:'badge',text:STATUS_LABEL[item.status]})]),el('p',{text:item.detail})]);}
function statusPanel(items,overall){
  const panel=el('section',{class:'card'},[el('h2',{text:'Status & maintenance'}),el('p',{class:'muted',text:`MultiTree ${APP_VERSION} · runtime ${RUNTIME}. A check shows “Up to date” only when this page has evidence for it.`})]);
  panel.append(el('div',{class:`notice overall status-${overall}`,role:'status',text:`Overall: ${STATUS_LABEL[overall]}`}));
  panel.append(el('h3',{text:'For Jira administrators'}),el('div',{class:'status-grid'},items.filter(i=>i.audience==='admin').map(statusCard)));
  panel.append(button('Re-run checks',()=>refreshLibrary()),button(busy&&integrityState.running?'Scanning…':'Run integrity scan',runScan,true));
  if(integrityState.state==='ok' && integrityState.result.findings.length){
    const list=el('ul',{class:'findings'});
    for(const f of integrityState.result.findings)list.append(el('li',{class:`finding status-${f.status}`},[el('span',{class:'badge',text:STATUS_LABEL[f.status]}),' ',el('strong',{text:f.title}),el('div',{text:f.detail})]));
    panel.append(el('details',{class:'findings-box',open:integrityState.result.action+integrityState.result.review>0},[el('summary',{text:`Scan results (${integrityState.result.findings.length})`}),list]));
  }
  const guide=el('table',{},[el('thead',{},el('tr',{},[el('th',{text:'Change'}),el('th',{text:'Developer needed?'}),el('th',{text:'Where'})])),el('tbody',{},CHANGE_GUIDE.map(([change,dev,where])=>el('tr',{},[el('td',{text:change}),el('td',{text:dev?'Yes':'No'}),el('td',{text:where})])))]);
  panel.append(el('h3',{text:'What can I change myself?'}),guide);
  const tech=el('details',{class:'maintainer'},[el('summary',{text:'For app maintainers (technical)'}),el('div',{class:'status-grid'},items.filter(i=>i.audience==='maintainer').map(statusCard)),
    el('h3',{text:'Safe update process'}),el('ol',{},['Detect: check the Forge changelog, npm outdated and npm audit each quarter.','Test: npm ci, npm test, npm run verify.','Deploy to development and repeat the acceptance checks.','Deploy to production; a Jira admin approves any permission upgrade.','Verify: open an issue, save a selection, run a JQL search.'].map(t=>el('li',{text:t}))),
    el('p',{},['Guides: ',el('a',{href:'https://developer.atlassian.com/platform/forge/changelog/',target:'_blank',rel:'noopener',text:'Forge changelog'}),' · ',el('a',{href:'https://developer.atlassian.com/platform/forge/function-reference/nodejs-runtime/',target:'_blank',rel:'noopener',text:'Node.js runtime'}),' · ',el('a',{href:'https://developer.atlassian.com/console/myapps',target:'_blank',rel:'noopener',text:'Developer console'})])]);
  panel.append(tech);
  const report=JSON.stringify(diagnostics({items,environment,preview:previewMode,moduleKey,libraryCount:libraryState.count,integrity:integrityState,userAgent:navigator.userAgent}),null,2);
  panel.append(el('h3',{text:'Support diagnostics'}),el('p',{class:'muted',text:'Contains version, environment and check results only. No tree names, options, issue data or account details.'}),
    button('Copy diagnostics',async()=>{try{await navigator.clipboard.writeText(report);copied='Diagnostics copied.';}catch{copied='Copy blocked by the browser. Select the text below and copy it.';}render();}),
    el('pre',{class:'diag',text:report}));
  if(copied)panel.append(note(copied));
  return panel;
}
function render(){
  root.replaceChildren();
  root.append(el('h1',{text:managerMode?'MultiTree Manager':'Build your multi-cascade hierarchy'}),el('p',{class:'muted',text:'Name your tiers, add options, or import branches from a CSV. Each field context has its own hierarchy.'}));
  if(previewMode)root.append(note('Local preview — trees are saved in this browser only. No Jira data changes.'));
  if(managerMode){const items=dashboardItems({backup:backupState,integrity:integrityState,library:libraryState,dirty:Boolean(isDirty()),environment,preview:previewMode,busy});const overall=overallStatus(items);
    root.append(el('nav',{class:'tabs','aria-label':'Tree Manager sections'},[['home','Home'],['hierarchies','Hierarchies'],['help','Help'],['status',`Status & maintenance · ${STATUS_LABEL[overall]}`]].map(([key,label])=>el('button',{type:'button',class:`tab ${tab===key?'active':''} ${key==='status'?'status-'+overall:''}`,'aria-current':tab===key?'page':null,text:label,onClick:()=>{tab=key;copied='';render();}}))));
    if(tab==='status'){root.append(statusPanel(items,overall));return;}
    if(tab==='home'){if(message)root.append(note(message,error?'error':''));root.append(homePanel(items,overall));return;}
    if(tab==='help'){root.append(helpPanel());return;}}
  if(message)root.append(note(message,error?'error':message.startsWith('Hierarchy saved')?'good':''));
  if(!managerMode && fieldState.migrate)root.append(note('This field still uses the older built-in storage (limited to 200 options). Your next Save hierarchy moves it to app storage automatically; existing issue values are unchanged.'));
  if(!managerMode && fieldState.source==='kvs' && !fieldState.pointerCurrent)root.append(note('Jira’s link to this hierarchy is out of date. Select Save hierarchy to refresh it.','error'));
  root.append(libraryPanel());
  if(navigation){root.append(note('Switching will discard your unsaved draft. Export it first if you want to keep it.'),button('Discard changes and continue',()=>{const next=navigation;navigation=null;draft=original?clone(original):null;treeName=selectedRecord?.name || '';next();}),button('Keep editing',()=>{navigation=null;render();}));return;}
  if(managerMode && !draft){root.append(note('Choose Edit beside a saved tree, or create your first tree.'));return;}
  if(managerMode)root.append(el('section',{class:'card'},[el('label',{},['Tree name',el('input',{value:treeName,maxLength:80,onChange:e=>{treeName=e.target.value;invalidate();}})]),el('p',{class:'muted',text:'This name appears in the field’s tree picker.'})]));
  const tiers=el('section',{class:'card'},[el('h2',{text:'1. Name your tiers'})]);
  const count=el('select',{onChange:e=>updateTierCount(Number(e.target.value)),disabled:busy},[1,2,3,4,5].map(n=>el('option',{value:String(n),text:String(n),selected:n===draft.tierLabels.length})));
  tiers.append(el('label',{},['Number of tiers',count]));
  tiers.append(el('div',{class:'tier-grid'},draft.tierLabels.map((label,i)=>el('label',{},[`Tier ${i+1}`,el('input',{value:label,maxLength:60,disabled:busy,onChange:e=>{draft.tierLabels[i]=e.target.value;invalidate();}})]))));
  root.append(tiers);
  const csv=el('section',{class:'card'},[el('h2',{text:'2. Import branches from CSV'}),el('p',{text:'One row per branch. Keep the IDs when editing an export; leave IDs blank for new options and we will create them. Choose whether to add branches or replace the options offered for new selections.'})]);
  csv.append(button('Download CSV template',()=>download('mcms-hierarchy-template.csv',templateCsv())),button('Export current hierarchy',()=>download('mcms-hierarchy.csv',exportCsv(draft))));
  csv.append(el('label',{},['How should this import work?',el('select',{disabled:busy,onChange:e=>{importMode=e.target.value;pending=null;message='Import mode changed. Choose the CSV again to preview.';render();}},[el('option',{value:'merge',text:'Add to existing options',selected:importMode==='merge'}),el('option',{value:'replace',text:'Replace active options',selected:importMode==='replace'})])]));
  if(importMode==='replace')csv.append(note('Only imported branches will be offered for new selections. Other options move to Removed options and can be restored. Existing issue values are preserved.'));
  csv.append(el('label',{},['Choose CSV to preview',el('input',{type:'file',accept:'.csv,text/csv',disabled:busy,onChange:importFile})]));
  csv.append(el('details',{},[el('summary',{text:'CSV format and import rules'}),el('p',{text:`Columns: tier1_id, tier1_label … tier5_id, tier5_label. Optional tier1_name … tier5_name columns rename the tiers (for example Country, State, Town, Street). Repeat the same names on each row, or fill them in on just one row. Blank or absent name columns keep existing tier names. Leave unused trailing tiers blank. Labels containing commas must be quoted. A child cannot skip a tier. Maximum: ${MAX_CSV_ROWS.toLocaleString('en-AU')} rows, ${MAX_NODES.toLocaleString('en-AU')} options, five tiers and a ${MAX_CSV_BYTES/1000000} MB file. The saved tree is limited to ${MAX_STORED_BYTES/1000} KB.`}),el('p',{text:'Add mode merges branches. Replace mode removes non-imported options from new selections while retaining their historical IDs. ID changes create new options. Keep exported IDs unchanged for renames. Exports neutralise labels beginning with spreadsheet formula characters.'})]));
  if(pending){const preview=el('div',{class:'card preview'},[el('h2',{text:`Import preview · ${pending.changes.length} changes`})]);preview.append(el('ul',{},pending.changes.slice(0,40).map(text=>el('li',{text}))));if(pending.changes.length>40)preview.append(el('p',{text:`…and ${pending.changes.length-40} more changes.`}));preview.append(button('Apply preview to draft',()=>{draft=pending.configuration;pending=null;message=managerMode?'Import applied to draft. Review the hierarchy, then Save tree template.':'Import applied to draft. Review the hierarchy below, then Save hierarchy.';error=false;render();},true),button('Discard preview',()=>{pending=null;message='Import discarded. No configuration changed.';render();}));csv.append(preview);}
  root.append(csv);
  const manual=el('section',{class:'card'},[el('h2',{text:'3. Manage your options'}),el('p',{class:'muted',text:'Expand to rename. Drag the ⠿ handle onto a sibling to place it before that option, or use Move up/down. Options stay under their current parent. Save to apply changes.'})]);
  const paths=enumeratePaths(draft.tree);
  const openComposer=(key)=>{addParent=key;if(key)expanded.add(key);render();};
  manual.append(button(`+ Add ${draft.tierLabels[0]}`,()=>openComposer(''),true));
  if(addParent!==null){
    const parent=paths.find(p=>p.map(n=>n.id).join('/')===addParent);
    const label=el('input',{placeholder:'New option name',maxLength:120,disabled:busy,'aria-label':'New option name'});
    const composer=el('div',{class:'composer'},[el('p',{text:parent?`Add under ${parent.map(n=>n.label).join(' → ')}`:`Add a top-level ${draft.tierLabels[0]}`}),el('div',{class:'row'},[label,button('Add',()=>{try{draft=addOption(draft,addParent,label.value);if(addParent)expanded.add(addParent);addParent=null;invalidate();render();}catch(e){fail(e);}},true),button('Cancel',()=>{addParent=null;render();})])]);
    manual.append(composer);requestAnimationFrame(()=>label.focus());
  }
  function renderNode(node,prefix=[],removed=false,restoreRoot=true){
    const ids=[...prefix,node.id],key=ids.join('/'),depth=ids.length;
    const children=(node.children || []).filter(n=>removed || n.active!==false);
    const details=el('details',{class:`option-node ${removed?'removed-node':''}`,open:expanded.has(key),onToggle:e=>{if(e.target.open)expanded.add(key);else expanded.delete(key);}});
    const controls=[];
    if(!removed){for(const [direction,label] of [[-1,'Move up'],[1,'Move down']])controls.push(button(label,e=>{e.preventDefault();e.stopPropagation();try{draft=moveOption(draft,key,direction);invalidate();render();}catch(err){fail(err);}}));}
    const handle=el('span',{class:'drag-handle',text:removed?'':'⠿',draggable:!removed && !busy,title:'Drag to reorder siblings',onDragstart:e=>{dragKey=key;e.dataTransfer.setData('text/plain',key);e.dataTransfer.effectAllowed='move';e.stopPropagation();},onDragend:()=>{dragKey=null;}});
    if(!removed && depth<draft.tierLabels.length)controls.push(button('+ Add child',e=>{e.preventDefault();e.stopPropagation();openComposer(key);}));
    if(!removed || restoreRoot)controls.push(button(removed?'Restore':'− Remove',e=>{e.preventDefault();e.stopPropagation();try{draft=setOptionActive(draft,key,removed);invalidate();message=removed?'Option restored to the draft. Save hierarchy to apply.':'Option removed from new selections in this draft. Existing issue values are preserved. Save hierarchy to apply.';render();}catch(err){fail(err);}}));
    details.append(el('summary',{onDragover:e=>{if(dragKey && !removed){e.preventDefault();e.dataTransfer.dropEffect='move';}},onDrop:e=>{e.preventDefault();e.stopPropagation();if(!dragKey || removed)return;try{if(dragKey!==key)draft=reorderOption(draft,dragKey,key);dragKey=null;invalidate();render();}catch(err){dragKey=null;fail(err);}}},[handle,el('span',{class:'node-title',text:node.label}),el('span',{class:'pill',text:draft.tierLabels[depth-1]}),el('span',{class:'node-actions'},controls)]));
    details.append(el('div',{class:'node-content'},[el('label',{},['Option name',el('input',{value:node.label,maxLength:120,'aria-label':`Rename ${key}`,disabled:busy || removed,onChange:e=>{updateLabel(ids,e.target.value);render();}})]),el('details',{class:'identifier'},[el('summary',{text:'Permanent option ID'}),el('code',{text:key})])]));
    const nested=el('div',{class:'nested'});
    for(const child of children)nested.append(renderNode(child,ids,removed,false));
    details.append(nested);return details;
  }
  const activeTree=el('div',{class:'hierarchy-tree'});
  for(const node of draft.tree.filter(n=>n.active!==false))activeTree.append(renderNode(node));
  if(!activePaths(draft).length)activeTree.append(note('No active options. Add an option, import a CSV, or restore a removed branch.'));
  manual.append(activeTree);
  const removedRoots=paths.filter(p=>p.at(-1).active===false && p.slice(0,-1).every(n=>n.active!==false));
  if(removedRoots.length){const removed=el('details',{class:'removed-options'},[el('summary',{text:`Removed options (${removedRoots.length} ${removedRoots.length===1?'branch':'branches'})`}),el('p',{class:'muted',text:'Hidden from new selections. Historical issue values remain readable and searchable. Restore a branch to offer it again.'})]);for(const path of removedRoots)removed.append(renderNode(path.at(-1),path.slice(0,-1).map(n=>n.id),true));manual.append(removed);}
  root.append(manual);
  if(!managerMode || selectedRecord)root.append(historyPanel());
  if(!managerMode)root.append(el('details',{class:'card history'},[el('summary',{text:'Restore from a backup file'}),el('p',{class:'muted',text:'Choose a MultiTree backup (.json) downloaded from MultiTree Manager → Home. This field\'s copy is loaded into your draft only; nothing changes until you select Save hierarchy.'}),
    el('label',{},['Backup file',el('input',{type:'file',accept:'.json,application/json',disabled:busy,onChange:restoreFromFile})])]));
  const actions=el('div',{class:'actions'},[button(busy?'Saving…':managerMode?'Save tree template':'Save hierarchy',save,true),button('Discard draft',()=>{draft=managerMode && !selectedRecord?null:clone(original);if(managerMode)treeName=selectedRecord?.name || '';pending=null;message='Draft discarded.';error=false;render();})]);
  if(pending)actions.append(el('span',{text:'Apply or discard the import preview before saving.'}));
  actions.querySelector('button').disabled=busy || Boolean(pending);
  // Safe-save guard sits in the sticky action bar, so it is always in view wherever Save was selected.
  if(pendingHidden){const list=el('ul',{class:'guard-list'},pendingHidden.slice(0,15).map(h=>el('li',{text:h.label})));if(pendingHidden.length>15)list.append(el('li',{text:`…and ${pendingHidden.length-15} more`}));
    actions.replaceChildren(el('div',{class:'save-guard',role:'alertdialog','aria-label':'Confirm hiding options'},[el('h2',{text:`This save hides ${countOf(pendingHidden.length,'option')} from new selections`}),el('p',{text:'Work items that already use them keep their values, and you can restore them later from Removed options or Version history. Check this is intended:'}),list,
      button('Hide them and save',()=>{confirmHidden=true;pendingHidden=null;save();},true),button('Go back and review',()=>{pendingHidden=null;render();})]));}
  root.append(actions);
  if(pendingHidden)actions.querySelector('.save-guard button')?.focus();
}
async function start(){try{
  if(previewMode){viewerAccountId='preview-user';managerMode=previewBuild?(typeof __PREVIEW_MANAGER__!=='undefined' && __PREVIEW_MANAGER__===true):new URLSearchParams(location.search).get('manager')==='1';original=managerMode?null:defaultConfig();}
  else {({view,invoke,router}=await import('@forge/bridge'));const context=await view.getContext();viewerAccountId=context.accountId||'';managerMode=context.moduleKey==='mcms-tree-manager';fieldContext={fieldId:context.extension?.fieldId,contextId:context.extension?.fieldContextId};moduleKey=context.moduleKey || '';environment=context.environmentType || '';if(!managerMode && context.extension?.entryPoint!=='contextConfig')throw new Error('Open MultiTree Manager or a field’s context configuration.');if(!managerMode){const loaded=await call('loadFieldTree',{});fieldState={revision:loaded.revision,source:loaded.source,pointerCurrent:loaded.pointerCurrent,migrate:loaded.migrate,updatedAt:loaded.updatedAt,updatedBy:loaded.updatedBy};original=prepareConfig(loaded.configuration);}else original=null;}
  draft=original?clone(original):null;for(const node of draft?.tree || [])expanded.add(node.id);if(managerMode){tab='home';await loadBackupStatus();}try{recordLibrary(await libraryCall('listTrees'));}catch(e){recordLibraryFailure(e);if(managerMode){tab='status';}}render();
}catch(e){root.replaceChildren(el('h1',{text:'Hierarchy unavailable'}),note(e.message,'error'));}}
start();
