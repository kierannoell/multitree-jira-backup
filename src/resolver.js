import { makeResolver } from '@forge/resolver';
import { asApp, asUser, route, assumeTrustedRoute } from '@forge/api';
import { configurationSelector } from './config-context.js';
import { kvs, WhereConditions } from '@forge/kvs';
import { randomUUID } from 'node:crypto';
import { createLibrary, TREE_PREFIX } from './tree-library.js';
import { createFieldStore, resolveSaved } from './field-store.js';
import { isPointer } from './storage.js';
import { createCache, currentLabels } from './suggestions.js';
import { createHistory } from './history.js';
import { runIntegrityScan } from './integrity.js';
import { createBackupService } from './backup.js';
import { APP_VERSION } from './admin-status.js';

async function assertAdmin({context}) {
  if(!context?.accountId)throw new Error('Jira administrator access required.');
  const response=await asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
  if(!response.ok || !(await response.json()).permissions?.ADMINISTER?.havePermission)throw new Error('Jira administrator access required.');
}
// Reads exactly one context configuration. Field and context come from Forge's
// trusted invocation context, never from the payload.
export async function readOneConfiguration(fieldId,query){
  const response=await asApp().requestJira(assumeTrustedRoute(`/rest/api/3/app/field/${fieldId}/context/configuration?${query}`));
  if(!response.ok) throw new Error(`Could not load field configuration (HTTP ${response.status}).`);
  const result=await response.json();
  if(!Array.isArray(result.values) || result.values.length>1 || result.isLast===false) throw new Error('Ambiguous field configuration. Ask an administrator to review this context.');
  return result.values[0] || null;
}
async function listEntries(prefix){
  const entries=[];let cursor;
  do {let query=kvs.query().where('key',WhereConditions.beginsWith(prefix)).limit(10);if(cursor)query=query.cursor(cursor);const page=await query.getMany();entries.push(...page.results.filter(r=>!r.key.endsWith(':lock')));cursor=page.nextCursor;}while(cursor);
  return entries;
}
const listByPrefix=async prefix=>(await listEntries(prefix)).map(r=>r.value);
const now=()=>new Date().toISOString();
const history=createHistory({store:kvs});
const library=createLibrary({store:kvs,assertAdmin,history,newId:randomUUID,now,list:async()=>(await listByPrefix(TREE_PREFIX)).sort((a,b)=>a.name.localeCompare(b.name))});
const readContextConfig=async({fieldId,contextId})=>
  (await readOneConfiguration(fieldId,new URLSearchParams({fieldContextId:contextId,maxResults:'2'}).toString()))?.configuration ?? null;
const fields=createFieldStore({store:kvs,assertAdmin,now,history,readContextConfig});
// Read-only scan; admin only.
const backups=createBackupService({listEntries,store:kvs,assertAdmin,appVersion:APP_VERSION,now});
const integrityScan=async request=>{await assertAdmin(request);return runIntegrityScan({store:kvs,listEntries,readContextConfig,now});};

const treeCache=createCache();
// Cached by storage key + pointer revision; v1 inline and default configs need no storage read.
export const resolveCached=(fieldId,saved)=>isPointer(saved)
  ? treeCache.get(`${saved.key}@${saved.revision}`,()=>resolveSaved(kvs,fieldId,saved))
  : resolveSaved(kvs,fieldId,saved);
async function issueHierarchy(context){
  const {fieldId,query}=configurationSelector(context.extension);
  const entry=await readOneConfiguration(fieldId,query);
  return (await resolveCached(fieldId,entry?.configuration ?? null)).configuration;
}
const loadHierarchy=async({context})=>issueHierarchy(context);
// Issue view: current labels for the saved IDs. Read-only; unknown IDs fall back to the saved snapshot.
const loadCurrentLabels=async({context,payload})=>currentLabels(await issueHierarchy(context),payload?.keys);
// Only library and field-save operations accept a configuration payload; each checks Jira admin permission.
export const handler=makeResolver({
  listTrees:r=>library.list(r),getTree:r=>library.get(r),saveTree:r=>library.save(r),archiveTree:r=>library.archive(r),
  loadFieldTree:r=>fields.load(r),saveFieldTree:r=>fields.save(r),
  fieldHistory:r=>fields.listHistory(r),fieldVersion:r=>fields.getVersion(r),treeHistory:r=>library.listHistory(r),treeVersion:r=>library.getVersion(r),
  integrityScan,
  backupAll:r=>backups.create(r),backupStatus:r=>backups.status(r),
  loadHierarchy,currentLabels:loadCurrentLabels
});
