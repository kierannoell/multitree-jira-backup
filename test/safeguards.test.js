import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultConfig,prepareConfig,addOption,setOptionActive,restoreVersion,hiddenByChange} from '../src/config.js';
import {compactTree,expandTree} from '../src/storage.js';
import {buildBackup,validateBackup,findFieldInBackup,createBackupService,META_KEY} from '../src/backup.js';
import {GUIDES,searchGuides} from '../src/help-content.js';
import {dashboardItems,STATUS} from '../src/admin-status.js';
import {writePaths,readPaths} from '../src/model.js';
import {syntheticTree} from './fixtures/synthetic-tree.js';
const rec=(f,c,config,rev=3)=>({key:`mcms-field:${f}:${c}`,value:{revision:rev,updatedAt:'2026-11-20T00:00:00Z',tree:compactTree(config)}});

test('backup holds every field context and template, and restores a field exactly',()=>{
  const big=prepareConfig(syntheticTree());
  const b=buildBackup({fieldEntries:[rec('customfield_1',10,big),{key:'mcms-field:customfield_1:10:lock',value:true}],templateEntries:[{key:'mcms-template:t1',value:{id:'t1',name:'Org',revision:2,tree:compactTree(defaultConfig())}},{key:'mcms-template:old',value:{id:'old',name:'Legacy',revision:1,configuration:defaultConfig()}}],appVersion:'0.7.3',now:'2026-11-23T00:00:00Z'});
  assert.equal(b.fields.length,1);assert.equal(b.templates.length,2);
  const json=JSON.parse(JSON.stringify(b));
  const entry=findFieldInBackup(json,'customfield_1','10');
  assert.deepEqual(expandTree(entry.tree),big);
  assert.equal(findFieldInBackup(json,'customfield_1','99'),null);
});
test('invalid backup files are refused with a readable message',()=>{
  assert.throws(()=>validateBackup({format:'other'}),/not a MultiTree backup/);
  assert.throws(()=>validateBackup({format:'multitree-backup',version:1,fields:[{tree:{version:2,tree:'x'}}],templates:[]}));
});
test('restoring from a backup keeps work items saved since then valid',()=>{
  const old=defaultConfig();const now=addOption(old,'','Research Office');
  const value=writePaths([['research-office']],prepareConfig(now).tree);
  const restored=restoreVersion(expandTree(compactTree(old)),now);
  assert.deepEqual(readPaths(value,restored.tree),[['research-office']]);
  assert.doesNotThrow(()=>prepareConfig(restored,now));
});
test('backup service records the last backup and requires admin',async()=>{
  const data=new Map();const store={get:async k=>data.get(k),set:async(k,v)=>{data.set(k,v)}};
  const svc=createBackupService({store,listEntries:async p=>p==='mcms-field:'?[rec('customfield_1',10,defaultConfig())]:[],assertAdmin:async r=>{if(!r.context?.accountId)throw Error('Jira administrator access required.')},appVersion:'0.7.3',now:()=>'2026-11-23T01:00:00Z'});
  const b=await svc.create({context:{accountId:'u1'}});
  assert.equal(b.fields.length,1);
  assert.deepEqual(data.get(META_KEY),{at:'2026-11-23T01:00:00Z',by:'u1',fields:1,templates:0});
  assert.equal((await svc.status({context:{accountId:'u1'}})).fields,1);
  await assert.rejects(svc.create({context:{}}),/administrator/);
});
test('safe-save guard lists active options a change would hide, and nothing for safe edits',()=>{
  const base=defaultConfig();
  assert.deepEqual(hiddenByChange(base,addOption(base,'','New')),[]);
  const renamed=structuredClone(base);renamed.tree[0].label='Technology';
  assert.deepEqual(hiddenByChange(base,prepareConfig(renamed)),[]);
  const hidden=hiddenByChange(base,setOptionActive(base,'digital',false));
  assert.equal(hidden.length,7);assert.ok(hidden.some(h=>h.key==='digital/product/discovery'&&h.label==='Digital → Product → Discovery'));
});
test('help search finds guides by what admins see',()=>{
  assert.equal(searchGuides('').length,GUIDES.length);
  assert.ok(searchGuides('missing app storage').some(g=>g.id==='field-load'));
  assert.ok(searchGuides('couldn\'t save').some(g=>g.id==='wont-save'));
  assert.ok(searchGuides('quick filter').some(g=>g.id==='filters-empty'));
  assert.deepEqual(searchGuides('zzzz'),[]);
});
test('home backup status: none, recent and overdue',()=>{
  const today='2026-11-23T00:00:00Z';const f=items=>items.find(i=>i.key==='backup');
  assert.equal(f(dashboardItems({today,backup:{state:'none'}})).status,STATUS.REVIEW);
  assert.equal(f(dashboardItems({today,backup:{state:'ok',at:'2026-11-20T00:00:00Z',fields:2,templates:1}})).status,STATUS.OK);
  assert.equal(f(dashboardItems({today,backup:{state:'ok',at:'2026-07-01T00:00:00Z',fields:2,templates:1}})).status,STATUS.REVIEW);
  assert.equal(f(dashboardItems({today})).status,STATUS.UNCHECKED);
});

import { countOf } from '../src/admin-status.js';
test('0.7.4: counts read correctly in singular and plural', () => {
  assert.equal(countOf(1, 'field context'), '1 field context');
  assert.equal(countOf(2, 'field context'), '2 field contexts');
  assert.equal(countOf(0, 'template'), '0 templates');
  const item = dashboardItems({ backup: { state: 'ok', at: new Date().toISOString(), fields: 1, templates: 1 }, integrity: { state: 'unchecked' }, library: { state: 'unchecked' }, dirty: false, environment: '', preview: false, busy: false }).find(i => i.key === 'backup');
  assert.match(item.detail, /\(1 field context, 1 template\)/);
});
