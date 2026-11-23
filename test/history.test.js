import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultConfig,prepareConfig,addOption,setOptionActive,restoreVersion} from '../src/config.js';
import {createHistory,HISTORY_LIMIT,versionKey} from '../src/history.js';
import {createFieldStore} from '../src/field-store.js';
import {createLibrary} from '../src/tree-library.js';
import {readPaths,writePaths,optionsAtTier} from '../src/model.js';
import {syntheticTree} from './fixtures/synthetic-tree.js';
function memoryStore(){const data=new Map();return {data,get:async k=>structuredClone(data.get(k)),set:async(k,v,o)=>{if(o?.keyPolicy==='FAIL_IF_EXISTS'&&data.has(k))throw Error('exists');data.set(k,structuredClone(v));},delete:async k=>{data.delete(k);}};}
let clock=0;const now=()=>`2026-11-09T10:${String(clock++%60).padStart(2,'0')}:00Z`;
function fieldFixture(saved=null){
  const store=memoryStore();const history=createHistory({store});
  const fields=createFieldStore({store,history,now,assertAdmin:async()=>{},readContextConfig:async()=>saved});
  const req=(payload={},accountId='acc-1')=>({payload,context:{accountId,extension:{entryPoint:'contextConfig',fieldId:'customfield_10110',fieldContextId:10220}}});
  return {store,fields,req};
}
test('field history keeps the last 20 versions with who and when',async()=>{
  const {store,fields,req}=fieldFixture();let config=defaultConfig();
  for(let i=1;i<=25;i++){config=addOption(config,'',`Option ${i}`);await fields.save(req({configuration:config,baseRevision:i-1},i%2?'acc-1':'acc-2'));}
  const entries=await fields.listHistory(req());
  assert.equal(entries.length,HISTORY_LIMIT);
  assert.deepEqual(entries.map(e=>e.revision),Array.from({length:20},(_,i)=>25-i));
  assert.equal(entries[0].savedBy,'acc-1');assert.equal(entries[1].savedBy,'acc-2');
  assert.ok(entries[0].savedAt.startsWith('2026-11-09'));
  assert.equal(entries[0].optionCount,defaultConfig().allowedPathKeys.length+25);
  assert.equal(store.data.has(versionKey('field','customfield_10110:10220',5)),false,'old versions are deleted');
  assert.equal([...store.data.keys()].filter(k=>k.startsWith('mcms-history:field:')).length,20);
  await assert.rejects(fields.getVersion(req({revision:3})),/no longer kept/);
  const v10=await fields.getVersion(req({revision:10}));
  assert.ok(v10.configuration.allowedPathKeys.includes('option-10'));
  assert.ok(!v10.configuration.allowedPathKeys.includes('option-11'));
});
test('migrating a v1 inline field keeps the old hierarchy as version 0',async()=>{
  const inline=addOption(defaultConfig(),'','Legacy');
  const {fields,req}=fieldFixture(inline);
  await fields.save(req({configuration:addOption(inline,'','New'),baseRevision:0}));
  const entries=await fields.listHistory(req());
  assert.deepEqual(entries.map(e=>e.revision),[1,0]);
  assert.equal(entries[1].note,'Before move to app storage');
  assert.deepEqual((await fields.getVersion(req({revision:0}))).configuration,prepareConfig(inline));
});
test('restoring an older version keeps every saved issue path valid',()=>{
  const v1=defaultConfig();
  const v2=addOption(setOptionActive(v1,'operations/planning',false),'digital','Research');
  const renamed=structuredClone(v2);renamed.tree[0].label='Technology';const current=prepareConfig(renamed);
  const issue=writePaths([['digital','research'],['digital','product']],current.tree);
  const restored=restoreVersion(v1,current);
  assert.equal(restored.tree[0].label,'Digital','old labels come back');
  assert.ok(optionsAtTier([],1,restored.tree).some(p=>p[0].id==='operations'));
  assert.ok(optionsAtTier([['operations']],2,restored.tree).some(p=>p.at(-1).id==='planning'),'option removed later is offered again');
  assert.deepEqual(readPaths(issue,restored.tree).length,2,'option added later still reads');
  assert.ok(!optionsAtTier([['digital']],2,restored.tree).some(p=>p.at(-1).id==='research'),'but is not offered for new selections');
  assert.doesNotThrow(()=>prepareConfig(restored,current));
});
test('restore keeps deeper tier names and works on a 367-option tree',()=>{
  const big=prepareConfig(syntheticTree());
  const deeper=structuredClone(big);deeper.tierLabels.push('Team');deeper.tree[0].children[0].children[0].children=[{id:'team-a',label:'Team A',children:[]}];
  const current=prepareConfig(deeper);
  const restored=restoreVersion(big,current);
  assert.deepEqual(restored.tierLabels,['Portfolio','Function','Sub-function','Team']);
  assert.equal(restored.allowedPathKeys.length,368);
});
test('template history: first v0.7 save keeps the v0.6 state, then each save is versioned',async()=>{
  const store=memoryStore();const history=createHistory({store});
  store.data.set('mcms-template:t1',{id:'t1',name:'Old',configuration:defaultConfig(),revision:4,archived:false,updatedAt:'2026-11-01T00:00:00Z'});
  const library=createLibrary({store,history,list:async()=>[],assertAdmin:async()=>{},newId:()=>'x',now});
  const saved=await library.save({payload:{id:'t1',revision:4,name:'Renamed',configuration:addOption(defaultConfig(),'','More')},context:{accountId:'acc-9'}});
  assert.equal(saved.revision,5);
  const entries=await library.listHistory({payload:{id:'t1'}});
  assert.deepEqual(entries.map(e=>[e.revision,e.name]),[[5,'Renamed'],[4,'Old']]);
  assert.equal(entries[0].savedBy,'acc-9');
  assert.deepEqual((await library.getVersion({payload:{id:'t1',revision:4}})).configuration,defaultConfig());
  await assert.rejects(library.listHistory({payload:{id:'../bad'}}),/Invalid tree ID/);
});
